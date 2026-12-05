// server/controllers/tts.controller.js
//
// Free by default: uses Microsoft Edge's online neural voices via the "node-edge-tts" package.
// If GOOGLE_TTS_API_KEY is set, it switches to Google Cloud Text-to-Speech instead.
// No client changes are needed either way.
//
// Setup (free mode):   cd server && npm install node-edge-tts
// ES module syntax. If your server uses CommonJS, change the imports/exports to require/module.exports.
import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";

// ---------- Settings ----------
const EDGE_VOICE = process.env.EDGE_TTS_VOICE || "en-IN-NeerjaNeural"; // en-IN-PrabhatNeural = male
const GOOGLE_VOICE = process.env.GOOGLE_TTS_VOICE || "en-IN-Neural2-D";
const GOOGLE_ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";

const MAX_TEXT_LENGTH = 400;        // characters per request
const REQUESTS_PER_MINUTE = 60;     // per user
const DAILY_CHAR_CAP = 15000;       // per user per day (about 5 interviews)
const EDGE_APP_DAILY_CAP = 400000;  // whole app per day, to stay polite to the free service
const GOOGLE_MONTHLY_CAP = 900000;  // whole app per month (Google mode only)
const EDGE_MAX_PARALLEL = 3;        // simultaneous Edge TTS connections
const CACHE_MAX = 300;              // cached audio clips

const getProvider = () => (process.env.GOOGLE_TTS_API_KEY ? "google" : "edge");

// ---------- In-memory state (resets when the server restarts) ----------
const cache = new Map();            // key -> Buffer
const minuteHits = new Map();       // userKey -> { start, count }
const dailyChars = new Map();       // userKey -> { day, chars }
let edgeApp = { day: "", chars: 0 };
let googleApp = { month: "", chars: 0 };

// ---------- Edge TTS (free) ----------
let edgeActive = 0;
const edgeQueue = [];

// Limits how many Edge TTS connections run at once
const withEdgeSlot = async (fn) => {
  if (edgeActive >= EDGE_MAX_PARALLEL) {
    await new Promise((resolve) => edgeQueue.push(resolve)); // slot is handed over by the finisher
  } else {
    edgeActive++;
  }
  try {
    return await fn();
  } finally {
    const next = edgeQueue.shift();
    if (next) next();
    else edgeActive--;
  }
};

const synthEdge = (text) =>
  withEdgeSlot(async () => {
    let mod;
    try {
      mod = await import("node-edge-tts");
    } catch {
      throw new Error("node-edge-tts is not installed (run: npm install node-edge-tts)");
    }
    const EdgeTTS = mod.EdgeTTS || mod.default?.EdgeTTS;

    const file = path.join(os.tmpdir(), `tts-${crypto.randomUUID()}.mp3`);
    let lastErr;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const tts = new EdgeTTS({
          voice: EDGE_VOICE,
          lang: EDGE_VOICE.split("-").slice(0, 2).join("-"), // e.g. "en-IN"
          outputFormat: "audio-24khz-48kbitrate-mono-mp3",
          rate: "-3%",
          timeout: 10000,
        });
        await tts.ttsPromise(text, file);
        const buf = await fs.readFile(file);
        if (!buf.length) throw new Error("empty audio");
        return buf;
      } catch (err) {
        lastErr = err;
      } finally {
        await fs.unlink(file).catch(() => {});
      }
    }
    throw lastErr;
  });

// ---------- Google Cloud TTS (optional, paid after the free allowance) ----------
const synthGoogle = async (text) => {
  const response = await fetch(GOOGLE_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_TTS_API_KEY,
    },
    body: JSON.stringify({
      input: { text },
      voice: {
        languageCode: GOOGLE_VOICE.split("-").slice(0, 2).join("-"),
        name: GOOGLE_VOICE,
      },
      audioConfig: { audioEncoding: "MP3", speakingRate: 0.98 },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Google TTS failed with status ${response.status}`);
  }
  const data = await response.json();
  if (!data.audioContent) throw new Error("Google TTS returned no audio");
  return Buffer.from(data.audioContent, "base64");
};

// ---------- Handler ----------
const sendAudio = (res, buf) => {
  res.set({
    "Content-Type": "audio/mpeg",
    "Content-Length": buf.length,
    "Cache-Control": "private, max-age=86400",
  });
  return res.send(buf);
};

export const synthesize = async (req, res) => {
  try {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > MAX_TEXT_LENGTH) {
      return res
        .status(400)
        .json({ message: `Text must be between 1 and ${MAX_TEXT_LENGTH} characters` });
    }

    const provider = getProvider();
    const voice = provider === "google" ? GOOGLE_VOICE : EDGE_VOICE;

    // Use whatever your auth middleware sets (adjust if yours differs)
    const userKey = String(req.userId || req.user?._id || req.user?.id || req.ip);

    // 1) Cache hit: instant
    const cacheKey = crypto.createHash("sha256").update(`${provider}|${voice}|${text}`).digest("hex");
    const cached = cache.get(cacheKey);
    if (cached) return sendAudio(res, cached);

    // 2) Per-user requests per minute
    const now = Date.now();
    const hit = minuteHits.get(userKey);
    if (!hit || now - hit.start > 60000) {
      minuteHits.set(userKey, { start: now, count: 1 });
    } else if (++hit.count > REQUESTS_PER_MINUTE) {
      res.set("Retry-After", "30");
      return res.status(429).json({ message: "Too many voice requests. Please slow down." });
    }

    // 3) Daily per-user cap and app-wide caps
    const day = new Date().toISOString().slice(0, 10);
    const month = day.slice(0, 7);

    const daily = dailyChars.get(userKey);
    const usedToday = daily && daily.day === day ? daily.chars : 0;
    if (usedToday + text.length > DAILY_CHAR_CAP) {
      return res.status(429).json({ message: "Daily voice limit reached" });
    }

    if (provider === "edge") {
      if (edgeApp.day !== day) edgeApp = { day, chars: 0 };
      if (edgeApp.chars + text.length > EDGE_APP_DAILY_CAP) {
        return res.status(503).json({ message: "Voice service is temporarily unavailable" });
      }
    } else {
      if (googleApp.month !== month) googleApp = { month, chars: 0 };
      if (googleApp.chars + text.length > GOOGLE_MONTHLY_CAP) {
        return res.status(503).json({ message: "Voice service is temporarily unavailable" });
      }
    }

    // 4) Generate the audio
    const audio = provider === "google" ? await synthGoogle(text) : await synthEdge(text);

    // Count usage only after success
    dailyChars.set(userKey, { day, chars: usedToday + text.length });
    if (provider === "edge") edgeApp.chars += text.length;
    else googleApp.chars += text.length;

    cache.set(cacheKey, audio);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);

    return sendAudio(res, audio);
  } catch (err) {
    console.error("TTS error:", err.message);
    return res.status(502).json({ message: "Voice service error" });
  }
};

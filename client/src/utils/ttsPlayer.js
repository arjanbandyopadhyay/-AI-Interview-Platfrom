// client/src/utils/ttsPlayer.js
import axios from "axios";
import { ServerUrl } from "../App";
let audioEl = null;
let currentDone = null;

const getAudio = () => {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = "auto";
    audioEl.setAttribute("playsinline", "");
  }
  return audioEl;
};

// Tiny silent WAV used only to "unlock" audio playback
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

export const unlockAudio = () => {
  try {
    const a = getAudio();
    a.src = SILENT_WAV;
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  } catch {}
};

// Split text into chunks of whole sentences (<= max characters) so the first
// chunk starts playing quickly and each request stays small.
export const splitIntoChunks = (text, max = 220, firstMax = 110) => {
  const sentences = (text.match(/[^.!?]+[.!?]*/g) || [text])
    .map((s) => s.trim())
    .filter(Boolean);

  const pieces = [];
  for (const s of sentences) {
    if (s.length > 380) {
      // very long sentence: split on whitespace
      (s.match(/.{1,380}(\s|$)/g) || [s]).forEach((p) => pieces.push(p.trim()));
    } else {
      pieces.push(s);
    }
  }

  const chunks = [];
  let cur = "";
  for (const p of pieces) {
    const limit = chunks.length === 0 ? firstMax : max; // keep the first chunk short so audio starts sooner
    if (cur && (cur + " " + p).length > limit) {
      chunks.push(cur);
      cur = p;
    } else {
      cur = cur ? cur + " " + p : p;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
};

// Ask the server for speech audio; returns an object URL for an MP3 blob
export const fetchSpeech = async (text) => {
  const res = await axios.post(
    ServerUrl + "/api/tts",
    { text },
    { responseType: "blob", withCredentials: true, timeout: 8000 }
  );
  return URL.createObjectURL(res.data);
};

// Cache of speech requests (text -> Promise of an object URL, or null if it failed).
// Calling getSpeech() early (prefetch) means the audio is usually ready by the time it's needed.
const speechCache = new Map();

export const getSpeech = (text) => {
  if (!speechCache.has(text)) {
    const p = fetchSpeech(text)
      .catch(() => null)
      .then((url) => {
        if (!url) speechCache.delete(text); // don't remember failures
        return url;
      });
    speechCache.set(text, p);
  }
  return speechCache.get(text);
};

export const clearSpeechCache = () => {
  speechCache.forEach((p) => p.then((u) => u && URL.revokeObjectURL(u)).catch(() => {}));
  speechCache.clear();
};

// Play one audio URL; resolves when it ends (or is stopped), rejects on error
export const playUrl = (url, onStart) =>
  new Promise((resolve, reject) => {
    const a = getAudio();
    currentDone = resolve;
    a.onended = () => {
      currentDone = null;
      resolve();
    };
    a.onerror = () => {
      currentDone = null;
      reject(new Error("audio error"));
    };
    a.src = url;
    a.play()
      .then(() => onStart && onStart())
      .catch((err) => {
        currentDone = null;
        reject(err);
      });
  });

export const stopSpeech = () => {
  if (audioEl) {
    audioEl.onended = null;
    audioEl.onerror = null;
    try {
      audioEl.pause();
    } catch {}
  }
  if (currentDone) {
    const done = currentDone;
    currentDone = null;
    done();
  }
};

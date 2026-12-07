import { motion } from "motion/react";
import { FaMicrophone, FaMicrophoneSlash, FaRobot } from 'react-icons/fa';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ServerUrl } from '../App';
import RatingModal from './RatingModal';
import { splitIntoChunks, getSpeech, clearSpeechCache, playUrl, stopSpeech } from '../utils/ttsPlayer';

const SLOW_CLOUD_MS = 3500;
const SILENCE_MS = 2000;
const FILLERS = ["Mm-hmm.", "Okay.", "I see.", "Right."];

const formatTime = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

function AudioBars({ active }) {
  return (
    <div className="flex items-center gap-[3px] h-4">
      {[0, 1, 2, 3].map((i) => (
        <motion.span
          key={i}
          className="w-[3px] h-full rounded-full bg-white"
          style={{ originY: 0.5 }}
          animate={active ? { scaleY: [0.3, 1, 0.5, 0.9, 0.3] } : { scaleY: 0.3 }}
          transition={
            active
              ? { duration: 0.9, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }
              : { duration: 0.2 }
          }
        />
      ))}
    </div>
  );
}

function BotAvatar({ state }) {
  const speaking = state === "speaking";
  const listening = state === "listening";
  const thinking = state === "thinking";

  return (
    <div className="relative flex items-center justify-center w-44 h-44 sm:w-52 sm:h-52">
      {speaking &&
        [0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 border-emerald-400"
            initial={{ scale: 1, opacity: 0.6 }}
            animate={{ scale: 1.7, opacity: 0 }}
            transition={{ duration: 2, repeat: Infinity, delay: i * 0.6, ease: "easeOut" }}
          />
        ))}

      {listening && (
        <motion.span
          className="absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full border-2 border-teal-300"
          animate={{ scale: [1, 1.08, 1], opacity: [0.9, 0.4, 0.9] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      <motion.span
        className="absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-emerald-300 blur-2xl"
        animate={{ opacity: speaking ? [0.35, 0.65, 0.35] : 0.2 }}
        transition={{ duration: 1.2, repeat: speaking ? Infinity : 0, ease: "easeInOut" }}
      />

      <motion.div
        className="relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 shadow-xl flex items-center justify-center"
        animate={
          speaking
            ? { scale: [1, 1.05, 1] }
            : thinking
              ? { rotate: [0, 4, -4, 0] }
              : { y: [0, -4, 0] }
        }
        transition={{
          duration: speaking ? 0.9 : thinking ? 1.2 : 2.6,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      >
        <FaRobot className="text-white" size={56} />
        <span className="absolute -top-1 -right-1 w-10 h-10 rounded-full bg-teal-700 border-2 border-white shadow-md flex items-center justify-center">
          <AudioBars active={speaking} />
        </span>
      </motion.div>
    </div>
  );
}

const pickBestVoice = (voices) => {
  const english = voices.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  const pool = english.length ? english : voices;

  const score = (v) => {
    const n = v.name.toLowerCase();
    let s = 0;
    if (/natural|neural|online/.test(n)) s += 100;
    if (/google/.test(n)) s += 60;
    if (/premium|enhanced/.test(n)) s += 50;
    if (/aria|jenny|neerja|prabhat|samantha|serena|daniel|karen|moira|ava/.test(n)) s += 20;
    if (v.lang === "en-IN") s += 15;
    else if (v.lang === "en-US" || v.lang === "en-GB") s += 5;
    if (v.localService === false) s += 10;
    return s;
  };

  return [...pool].sort((a, b) => score(b) - score(a))[0];
};

function Step2Interview({ interviewData, onFinish }) {
  const { interviewId, opening, durationSec = 600, remainingSec = 600 } = interviewData;

  const [isMicOn, setIsMicOn] = useState(true);
  const [isAIPlaying, setIsAIPlaying] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState("");
  const [timeLeft, setTimeLeft] = useState(remainingSec);
  const [errorMsg, setErrorMsg] = useState("");
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [finishResult, setFinishResult] = useState(null);

  const recognitionRef = useRef(null);
  const wantMicRef = useRef(false);
  const aiSpeakingRef = useRef(false);
  const restartTimerRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const voiceRef = useRef(null);
  const speakIdRef = useRef(0);
  const cloudOkRef = useRef(true);
  const cloudStrikesRef = useRef(0);
  const endedRef = useRef(false);
  const startedRef = useRef(false);
  const submittingRef = useRef(false);
  const answerRef = useRef("");
  const submitRef = useRef(null);
  const questionIndexRef = useRef(0);
  const deadlineRef = useRef(Date.now() + remainingSec * 1000);
  const chatRef = useRef(null);
  const isMicOnRef = useRef(isMicOn);

  useEffect(() => {
    isMicOnRef.current = isMicOn;
  }, [isMicOn]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages]);

  const addMessage = (role, text) => setMessages((prev) => [...prev, { role, text }]);

  const updateAnswer = (value) => {
    answerRef.current = value;
    setAnswer(value);
  };

  useEffect(() => {
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      voiceRef.current = pickBestVoice(voices);
      setVoiceReady(true);
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    const readyTimer = setTimeout(() => setVoiceReady(true), 400);

    return () => {
      clearTimeout(readyTimer);
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const startMic = () => {
    wantMicRef.current = true;
    if (aiSpeakingRef.current) return;
    try {
      recognitionRef.current?.start();
    } catch {}
  };

  const stopMic = () => {
    wantMicRef.current = false;
    clearTimeout(restartTimerRef.current);
    try {
      recognitionRef.current?.stop();
    } catch {}
  };

  const toggleMic = () => {
    if (isMicOn && !isListening && !aiSpeakingRef.current) {
      startMic();
      return;
    }
    if (isMicOn) {
      stopMic();
    } else {
      startMic();
    }
    setIsMicOn(!isMicOn);
  };

  const prefetchSpeech = (text) => {
    if (!text || !cloudOkRef.current) return;
    splitIntoChunks(text).forEach((c) => getSpeech(c));
  };

  const speakWithBrowser = (text, onStart) =>
    new Promise((resolve) => {
      const voice = voiceRef.current;
      if (!window.speechSynthesis || !voice) {
        resolve();
        return;
      }

      let done = false;
      let poll = null;
      let cap = null;
      const end = () => {
        if (done) return;
        done = true;
        clearInterval(poll);
        clearTimeout(cap);
        resolve();
      };
      cap = setTimeout(end, text.length * 110 + 3000);

      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.98;
      u.pitch = 1;
      u.volume = 1;
      u.onstart = () => {
        onStart?.();
        poll = setInterval(() => {
          const synth = window.speechSynthesis;
          if (!synth.speaking && !synth.pending) end();
        }, 300);
      };
      u.onend = end;
      u.onerror = end;
      window.speechSynthesis.speak(u);
    });

  const speakText = (text, { restartMic = true } = {}) =>
    new Promise((resolve) => {
      const myId = ++speakIdRef.current;
      let finished = false;
      let started = false;
      let safetyTimer = null;

      const chunks = splitIntoChunks(text);
      const clips = chunks.map((c) => (cloudOkRef.current ? getSpeech(c) : Promise.resolve(null)));

      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(safetyTimer);

        if (myId !== speakIdRef.current) {
          resolve();
          return;
        }

        aiSpeakingRef.current = false;
        setIsAIPlaying(false);
        if (restartMic && isMicOnRef.current && !endedRef.current) {
          startMic();
        }
        resolve();
      };

      stopSpeech();
      window.speechSynthesis?.cancel();

      const markStarted = () => {
        if (started) return;
        started = true;
        aiSpeakingRef.current = true;
        setIsAIPlaying(true);
        stopMic();
      };

      const estimatedMs = text.length * 110 + chunks.length * 4000 + 3000;
      safetyTimer = setTimeout(() => {
        stopSpeech();
        window.speechSynthesis?.cancel();
        finish();
      }, estimatedMs);

      let index = 0;
      const speakNext = async () => {
        if (finished || myId !== speakIdRef.current) {
          finish();
          return;
        }
        if (index >= chunks.length) {
          setTimeout(finish, 150);
          return;
        }

        const i = index++;
        const clip = await Promise.race([
          clips[i],
          new Promise((r) => setTimeout(() => r("slow"), SLOW_CLOUD_MS)),
        ]);

        if (finished || myId !== speakIdRef.current) {
          finish();
          return;
        }

        let played = false;
        if (clip && clip !== "slow") {
          try {
            await playUrl(clip, markStarted);
            played = true;
            cloudStrikesRef.current = 0;
          } catch {}
        } else if (cloudOkRef.current) {
          cloudStrikesRef.current += 1;
          if (cloudStrikesRef.current >= 2) cloudOkRef.current = false;
        }

        if (finished || myId !== speakIdRef.current) {
          finish();
          return;
        }
        if (!played) {
          await speakWithBrowser(chunks[i], markStarted);
        }

        if (finished || myId !== speakIdRef.current) {
          finish();
          return;
        }
        speakNext();
      };

      speakNext();
    });

  useEffect(() => {
    prefetchSpeech(opening);
    FILLERS.forEach(prefetchSpeech);
  }, []);

  useEffect(() => {
    if (!voiceReady || startedRef.current) return;
    startedRef.current = true;
    addMessage("ai", opening);
    speakText(opening);
  }, [voiceReady]);

  const scheduleSilenceSubmit = () => {
    clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = setTimeout(() => {
      if (aiSpeakingRef.current || submittingRef.current || endedRef.current) return;
      const words = answerRef.current.trim().split(/\s+/).filter(Boolean).length;
      if (words >= 3) submitRef.current?.();
    }, SILENCE_MS);
  };

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = false;

    rec.onspeechstart = () => clearTimeout(silenceTimerRef.current);

    rec.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) {
          text += e.results[i][0].transcript + " ";
        }
      }
      if (text.trim()) {
        const joined = (answerRef.current ? answerRef.current.trimEnd() + " " : "") + text.trim();
        answerRef.current = joined;
        setAnswer(joined);
        scheduleSilenceSubmit();
      }
    };

    rec.onstart = () => setIsListening(true);

    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantMicRef.current = false;
        setIsMicOn(false);
        setErrorMsg("Microphone access is blocked. Allow it in your browser settings, or type your answer.");
      }
    };

    rec.onend = () => {
      setIsListening(false);
      if (wantMicRef.current && !aiSpeakingRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          try {
            rec.start();
          } catch {}
        }, 300);
      }
    };

    recognitionRef.current = rec;

    return () => {
      wantMicRef.current = false;
      clearTimeout(restartTimerRef.current);
      clearTimeout(silenceTimerRef.current);
      rec.onend = null;
      try {
        rec.abort();
      } catch {}
    };
  }, []);

  const finishInterview = async () => {
    endedRef.current = true;
    clearTimeout(silenceTimerRef.current);
    speakIdRef.current += 1;
    stopMic();
    stopSpeech();
    window.speechSynthesis?.cancel();
    setIsAIPlaying(false);
    aiSpeakingRef.current = false;
    setIsMicOn(false);
    setIsFinishing(true);
    try {
      const result = await axios.post(
        ServerUrl + "/api/interview/finish",
        { interviewId },
        { withCredentials: true }
      );
      setFinishResult(result.data);
      setShowRating(true);
    } catch (error) {
      console.error(error);
      endedRef.current = false;
      setErrorMsg(error?.response?.data?.message || "Could not finish the interview. Please try again.");
    } finally {
      setIsFinishing(false);
    }
  };

  const submitTurn = async (overrideText) => {
    if (submittingRef.current || endedRef.current) return;
    const text = (typeof overrideText === "string" ? overrideText : answerRef.current).trim();
    if (!text) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg("");
    clearTimeout(silenceTimerRef.current);
    stopMic();
    addMessage("you", text);
    updateAnswer("");

    const filler = speakText(FILLERS[Math.floor(Math.random() * FILLERS.length)], { restartMic: false });

    try {
      const result = await axios.post(
        ServerUrl + "/api/interview/turn",
        { interviewId, questionIndex: questionIndexRef.current, answer: text },
        { withCredentials: true, timeout: 45000 }
      );
      await filler;
      if (endedRef.current) return;

      const data = result.data;
      deadlineRef.current = Date.now() + data.remainingSec * 1000;

      if (data.ended) {
        if (data.spoken) {
          addMessage("ai", data.spoken);
          await speakText(data.spoken, { restartMic: false });
        }
        await finishInterview();
        return;
      }

      questionIndexRef.current = data.questionIndex;
      addMessage("ai", data.spoken);
      await speakText(data.spoken);
    } catch (error) {
      await filler;
      if (endedRef.current) return;
      const data = error?.response?.data;
      if (error?.response?.status === 409 && data?.ended) {
        await finishInterview();
        return;
      }
      setMessages((prev) => prev.slice(0, -1));
      updateAnswer(text);
      setErrorMsg(data?.message || "Could not process your answer. Please try again.");
      if (isMicOnRef.current) startMic();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  submitRef.current = submitTurn;

  const endInterview = async () => {
    setShowEndConfirm(false);
    await finishInterview();
  };

  useEffect(() => {
    const id = setInterval(() => {
      setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000)));
    }, 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (timeLeft !== 0 || endedRef.current) return;
    if (submittingRef.current) return;
    speakIdRef.current += 1;
    stopSpeech();
    window.speechSynthesis?.cancel();
    if (answerRef.current.trim()) {
      submitTurn();
    } else {
      finishInterview();
    }
  }, [timeLeft]);

  useEffect(() => {
    const endOnLeave = (e) => {
      if (e.persisted || endedRef.current) return;
      endedRef.current = true;
      try {
        fetch(ServerUrl + "/api/interview/finish", {
          method: "POST",
          credentials: "include",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ interviewId }),
        });
      } catch {}
    };
    window.addEventListener("pagehide", endOnLeave);
    return () => window.removeEventListener("pagehide", endOnLeave);
  }, [interviewId]);

  useEffect(() => {
    return () => {
      wantMicRef.current = false;
      clearTimeout(restartTimerRef.current);
      clearTimeout(silenceTimerRef.current);
      speakIdRef.current += 1;
      stopSpeech();
      clearSpeechCache();
      window.speechSynthesis.cancel();
    };
  }, []);

  const botState = isAIPlaying
    ? "speaking"
    : isSubmitting
      ? "thinking"
      : isMicOn && isListening
        ? "listening"
        : "idle";

  const botStatusText = {
    speaking: "Speaking…",
    thinking: "Thinking…",
    listening: "Listening…",
    idle: isMicOn ? "Tap the mic to resume" : "Mic off",
  }[botState];

  const canSubmit = answer.trim() !== "" && !isSubmitting && !isAIPlaying && !isFinishing;
  const lowTime = timeLeft <= 60;

  return (
    <div className="min-h-dvh bg-gradient-to-br from-emerald-50 via-white to-teal-100 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl min-h-[85vh] bg-white rounded-3xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">

        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-gray-200 bg-white">
          <h2 className="text-lg sm:text-xl font-bold text-emerald-600 truncate">AI Interview</h2>
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-right">
              <p className={`text-xl sm:text-2xl font-bold tabular-nums leading-none ${lowTime ? "text-red-600" : "text-gray-800"}`}>
                {formatTime(timeLeft)}
              </p>
              <p className="text-[10px] uppercase tracking-wide text-gray-400 mt-1">Time left</p>
            </div>
            <button
              onClick={() => setShowEndConfirm(true)}
              disabled={isFinishing}
              className="shrink-0 px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-600 text-sm font-semibold hover:bg-red-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isFinishing ? "Ending..." : "End Interview"}
            </button>
          </div>
        </div>

        <div className="h-1 bg-gray-100">
          <div
            className={`h-full transition-all duration-500 ${lowTime ? "bg-red-500" : "bg-emerald-500"}`}
            style={{ width: `${Math.min(100, (timeLeft / durationSec) * 100)}%` }}
          />
        </div>

        <div className="flex flex-col lg:flex-row flex-1 min-h-0">

          <div className="lg:w-[32%] flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-gray-200 bg-gradient-to-br from-emerald-50 to-teal-50 py-2 lg:py-8">
            <div className="max-lg:scale-[0.55] max-lg:-my-14 origin-center">
              <BotAvatar state={botState} />
            </div>
            <p className="text-sm font-semibold text-emerald-700">AI Interviewer</p>
            <p className="text-xs text-gray-500 h-4 mt-1">{botStatusText}</p>
          </div>

          <div className="flex-1 flex flex-col p-4 sm:p-6 min-h-0">
            <div
              ref={chatRef}
              className="flex-1 min-h-[200px] max-h-[40vh] lg:max-h-[48vh] overflow-y-auto space-y-3 pr-1"
            >
              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === "you" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm sm:text-base leading-relaxed ${
                      m.role === "you"
                        ? "bg-gradient-to-r from-emerald-600 to-teal-500 text-white rounded-br-md"
                        : "bg-emerald-50 border border-emerald-100 text-gray-800 rounded-bl-md"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {isSubmitting && (
                <div className="flex justify-start">
                  <div className="px-4 py-2.5 rounded-2xl rounded-bl-md bg-emerald-50 border border-emerald-100 text-gray-400 text-sm">
                    ...
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="mt-3 text-sm text-red-600" role="alert">{errorMsg}</p>
            )}

            <div className="mt-4 flex flex-col gap-3">
              <textarea
                rows={2}
                placeholder="Speak, or type your answer here..."
                value={answer}
                onChange={(e) => {
                  clearTimeout(silenceTimerRef.current);
                  updateAnswer(e.target.value);
                }}
                className="w-full bg-gray-100 p-3 sm:p-4 rounded-2xl resize-none outline-none border border-gray-200 focus:ring-2 focus:ring-emerald-500 transition text-gray-800"
              />

              <div className="flex items-center gap-3">
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <motion.button
                    onClick={toggleMic}
                    whileTap={{ scale: 0.9 }}
                    className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center rounded-full bg-black text-white shadow-lg"
                  >
                    {isMicOn ? <FaMicrophone size={20} /> : <FaMicrophoneSlash size={20} />}
                  </motion.button>
                  <span className="text-[10px] sm:text-xs text-gray-500 text-center max-w-[80px] leading-tight">
                    {botStatusText}
                  </span>
                </div>

                <motion.button
                  onClick={() => submitTurn()}
                  disabled={!canSubmit}
                  whileTap={canSubmit ? { scale: 0.95 } : undefined}
                  className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-500 text-white py-3 sm:py-4 rounded-2xl shadow-lg hover:opacity-90 transition font-semibold disabled:bg-gray-300 disabled:from-gray-300 disabled:to-gray-300 disabled:shadow-none disabled:cursor-not-allowed"
                >
                  {isSubmitting ? "Thinking..." : "Done answering"}
                </motion.button>
              </div>

              <button
                onClick={() => submitTurn("I'm not sure about this one. Could we move on?")}
                disabled={isSubmitting || isAIPlaying || isFinishing}
                className="self-center text-xs text-gray-400 hover:text-gray-600 underline disabled:opacity-40 disabled:no-underline"
              >
                Not sure? Skip this question
              </button>
            </div>
          </div>
        </div>
      </div>

      {showEndConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowEndConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-gray-800">End the interview?</h3>
            <p className="mt-2 text-sm text-gray-600 leading-relaxed">
              The interview will finish now, and your report will be based on the answers you have already given.
            </p>
            {answer.trim() && (
              <p className="mt-2 text-sm text-amber-600">
                Your current answer isn't submitted yet and won't be scored unless you submit it first.
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowEndConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50 transition"
              >
                Keep going
              </button>
              <button
                onClick={endInterview}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 transition"
              >
                End interview
              </button>
            </div>
          </div>
        </div>
      )}

      {showRating && (
        <RatingModal
          interviewId={interviewId}
          onDone={() => {
            setShowRating(false);
            onFinish(finishResult);
          }}
        />
      )}
    </div>
  );
}

export default Step2Interview;

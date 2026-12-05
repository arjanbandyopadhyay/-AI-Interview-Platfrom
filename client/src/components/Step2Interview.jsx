import Timer from './Timer';
import { motion } from "motion/react";
import { FaMicrophone, FaMicrophoneSlash, FaRobot } from 'react-icons/fa';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ServerUrl } from '../App';
import { BsArrowRight } from 'react-icons/bs';
import { splitIntoChunks, fetchSpeech, playUrl, stopSpeech } from '../utils/ttsPlayer';

/* ---------- Small animated pieces ---------- */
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

// Bot icon with pulse rings while speaking, soft ring while listening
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

/* ---------- Browser voice (fallback) ---------- */

// Prefer natural / neural / network voices over the default robotic ones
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
  const { interviewId, questions, userName } = interviewData;
  const [isIntroPhase, setIntroPhase] = useState(true);
  const [isMicOn, setIsMicOn] = useState(true);
  const recognitionRef = useRef(null);
  const [isAIPlaying, setIsAIPlaying] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [timeLeft, setTimeLeft] = useState(questions[0]?.timeLimit || 60);
  const [voiceReady, setVoiceReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [subtitle, setSubtitle] = useState("");

  // mic / timer state
  const [isListening, setIsListening] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);
  const wantMicRef = useRef(false);
  const aiSpeakingRef = useRef(false);
  const restartTimerRef = useRef(null);
  const voiceRef = useRef(null);      // browser fallback voice (kept in a ref so late loading can't restart the intro)
  const speakIdRef = useRef(0);       // identifies the latest speakText call
  const cloudOkRef = useRef(true);    // turns false for the session if the cloud voice fails

  const currentQuestion = questions[currentIndex];
  const isLastQuestion = currentIndex + 1 >= questions.length;
  const isMicOnRef = useRef(isMicOn);
  useEffect(() => {
    isMicOnRef.current = isMicOn;
  }, [isMicOn]);

  // ---------- Browser voices (used only as a fallback) ----------
  useEffect(() => {
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      voiceRef.current = pickBestVoice(voices);
      setVoiceReady(true);
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    // Don't block the interview forever if the browser reports no voices at all
    const readyTimer = setTimeout(() => setVoiceReady(true), 1500);

    return () => {
      clearTimeout(readyTimer);
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  // ---------- Mic controls ----------
  const startMic = () => {
    wantMicRef.current = true;
    if (aiSpeakingRef.current) return; // starts again when the AI finishes speaking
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

  // ---------- Text to speech ----------
  // Speaks one chunk with the browser voice (fallback path)
  const speakWithBrowser = (text, onStart) =>
    new Promise((resolve) => {
      const voice = voiceRef.current;
      if (!window.speechSynthesis || !voice) {
        resolve();
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.98;
      u.pitch = 1;
      u.volume = 1;
      u.onstart = () => onStart?.();
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });

  // Cloud voice first (Google Cloud TTS via our server), browser voice if it fails.
  // Audio for all chunks is requested up front, so chunk 2 is usually ready when chunk 1 ends.
  const speakText = (text, { restartMic = true } = {}) =>
    new Promise((resolve) => {
      const myId = ++speakIdRef.current;
      let finished = false;
      let started = false;
      let safetyTimer = null;

      const chunks = splitIntoChunks(text);

      const prefetched = chunks.map((c) =>
        cloudOkRef.current
          ? fetchSpeech(c).catch(() => {
              cloudOkRef.current = false; // stop trying cloud for the rest of this session
              return null;
            })
          : Promise.resolve(null)
      );

      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(safetyTimer);

        // free any audio that was fetched but never played
        prefetched.forEach((p) => p.then((u) => u && URL.revokeObjectURL(u)).catch(() => {}));

        // A newer speakText call took over: don't touch shared state
        if (myId !== speakIdRef.current) {
          resolve();
          return;
        }

        aiSpeakingRef.current = false;
        setIsAIPlaying(false);
        if (restartMic && isMicOnRef.current) {
          startMic();
        }
        setSubtitle("");
        resolve();
      };

      // Stop whatever is currently playing (cloud audio or browser voice)
      stopSpeech();
      window.speechSynthesis?.cancel();

      const markStarted = () => {
        if (started) return;
        started = true;
        aiSpeakingRef.current = true;
        setIsAIPlaying(true);
        stopMic();
      };

      const estimatedMs = text.length * 110 + chunks.length * 2000 + 8000;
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
          setTimeout(finish, 200);
          return;
        }

        const i = index++;
        const url = await prefetched[i];

        if (finished || myId !== speakIdRef.current) {
          if (url) URL.revokeObjectURL(url);
          finish();
          return;
        }

        try {
          if (!url) throw new Error("no cloud audio");
          await playUrl(url, markStarted);
        } catch {
          if (finished || myId !== speakIdRef.current) {
            finish();
            return;
          }
          await speakWithBrowser(chunks[i], markStarted);
        } finally {
          if (url) URL.revokeObjectURL(url);
        }

        if (finished || myId !== speakIdRef.current) {
          finish();
          return;
        }
        setTimeout(speakNext, 120); // short natural pause between chunks
      };

      setSubtitle(text);
      speakNext();
    });

  // ---------- Intro + question narration ----------
  useEffect(() => {
    if (!voiceReady) return;

    const runIntro = async () => {
      if (isIntroPhase) {
        await speakText(
          `Hi ${userName}, it's great to meet you today. I hope you're feeling confident and ready.`,
          { restartMic: false }
        );
        await speakText(
          "I will ask you a few questions based on your resume and the role. Just answer naturally, and take your time. Let's begin.",
          { restartMic: false }
        );
        setIntroPhase(false);
      } else if (currentQuestion) {
        await new Promise((r) => setTimeout(r, 800));
        await speakText(currentQuestion.question);
        // Start the countdown only after the question has been spoken
        setTimerRunning(true);
      }
    };

    runIntro();
  }, [voiceReady, isIntroPhase, currentIndex]);

  // Reset the clock whenever a new question appears (it starts after narration)
  useEffect(() => {
    if (isIntroPhase || !currentQuestion) return;
    setTimeLeft(currentQuestion.timeLimit || 60);
    setTimerRunning(false);
    
  }, [isIntroPhase, currentIndex]);

  // Countdown
  useEffect(() => {
    if (isIntroPhase || !currentQuestion || !timerRunning || feedback) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isIntroPhase, currentIndex, timerRunning, feedback]);

  // ---------- Speech recognition (with auto-restart for mobile) ----------
  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.lang = "en-IN"; // use "en-US" if you prefer
    rec.continuous = true;
    rec.interimResults = false;

    rec.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) {
          text += e.results[i][0].transcript + " ";
        }
      }
      if (text.trim()) {
        setAnswer((prev) => (prev ? prev.trimEnd() + " " : "") + text.trim());
      }
    };

    rec.onstart = () => setIsListening(true);

    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantMicRef.current = false;
        setIsMicOn(false);
        alert("Microphone access is blocked. Allow it in your browser settings, or type your answer.");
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
      rec.onend = null;
      try {
        rec.abort();
      } catch {}
    };
  }, []);

  // ---------- Submit / next / finish ----------
  const submitAnswer = async () => {
    if (isSubmitting) return;
    stopMic();
    setIsSubmitting(true);
    try {
      const result = await axios.post(
        ServerUrl + "/api/interview/submit-answer",
        {
          interviewId,
          questionIndex: currentIndex,
          answer,
          timeTaken: (currentQuestion.timeLimit || 60) - timeLeft,
        },
        { withCredentials: true }
      );
      setFeedback(result.data.feedback);
      setIsSubmitting(false);
      speakText(result.data.feedback, { restartMic: false });
    } catch (error) {
      console.error(error);
      setIsSubmitting(false);
      alert(error?.response?.data?.message || "Could not submit your answer. Please try again.");
    }
  };

  const handleNext = async () => {
    setAnswer('');
    setFeedback('');
    setTimerRunning(false);

    if (currentIndex + 1 >= questions.length) {
      finishInterview();
      return;
    }

    await speakText("Alright, let's move to the next question.", { restartMic: false });
    setCurrentIndex(currentIndex + 1);
  };

  const finishInterview = async () => {
    stopMic();
    stopSpeech();
    setIsMicOn(false);
    setIsFinishing(true);
    try {
      const result = await axios.post(
        ServerUrl + "/api/interview/finish",
        { interviewId },
        { withCredentials: true }
      );
      onFinish(result.data);
    } catch (error) {
      console.error(error);
      alert(error?.response?.data?.message || "Could not finish the interview. Please try again.");
    } finally {
      setIsFinishing(false);
    }
  };

  // Auto-submit when the time runs out
  useEffect(() => {
    if (isIntroPhase || !currentQuestion || !timerRunning) return;

    if (timeLeft === 0 && !isSubmitting && !feedback) {
      submitAnswer();
    }
    
  }, [timeLeft]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      wantMicRef.current = false;
      clearTimeout(restartTimerRef.current);
      speakIdRef.current += 1; // invalidate any running speakText call
      stopSpeech();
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
    thinking: "Evaluating your answer…",
    listening: "Listening…",
    idle: isMicOn ? "Tap the mic to resume" : "Mic off",
  }[botState];

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl min-h-[80vh] bg-white rounded-3xl shadow-2xl border border-gray-200 flex flex-col lg:flex-row overflow-hidden">

        {/* Left: Bot avatar + status */}
        <div className="w-full lg:w-[35%] bg-white flex flex-col items-center p-6 space-y-6 border-r border-gray-200">
          <div className="w-full max-w-md rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-100 shadow-xl py-8 flex flex-col items-center gap-2">
            <BotAvatar state={botState} />
            <p className="text-sm font-semibold text-emerald-700">AI Interviewer</p>
            <p className="text-xs text-gray-500 h-4">{botStatusText}</p>
          </div>

          {subtitle && (
            <div className="w-full max-w-md bg-gray-50 border border-gray-200 rounded-xl p-4 shadow-sm">
              <p className="text-gray-700 text-sm sm:text-base font-medium text-center leading-relaxed">
                {subtitle}
              </p>
            </div>
          )}

          <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl shadow-md p-6 space-y-5">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-500">Interview Status</span>
              {isAIPlaying && (
                <span className="text-sm font-semibold text-emerald-600">
                  AI Speaking
                </span>
              )}
            </div>
            <div className="h-px bg-gray-200"></div>
            <div className="flex justify-center">
              <Timer timeLeft={timeLeft} totalTime={currentQuestion?.timeLimit} />
            </div>

            <div className="h-px bg-gray-200"></div>
            <div className="grid grid-cols-2 gap-6 text-center">
              <div>
                <span className="text-2xl font-bold text-emerald-600">{currentIndex + 1}</span>
                <p className="text-xs text-gray-400">Current Question</p>
              </div>
              <div>
                <span className="text-2xl font-bold text-emerald-600">{questions.length}</span>
                <p className="text-xs text-gray-400">Total Questions</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Content Section */}
        <div className="flex-1 flex flex-col p-4 sm:p-6 md:p-8 relative">
          <h2 className="text-xl sm:text-2xl font-bold text-emerald-600 mb-6">
            AI Smart Interview
          </h2>

          {!isIntroPhase && (
            <div className="relative mb-6 bg-gray-50 p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm">
              <p className="text-xs sm:text-sm text-gray-400 mb-2">
                Question {currentIndex + 1} of {questions.length}
              </p>
              <div className="text-base sm:text-lg font-semibold text-gray-800 leading-relaxed">
                {currentQuestion?.question}
              </div>
            </div>
          )}

          <textarea
            placeholder="Type your answer here..."
            onChange={(e) => setAnswer(e.target.value)}
            value={answer}
            className="flex-1 bg-gray-100 p-4 sm:p-6 rounded-2xl resize-none outline-none border border-gray-200 focus:ring-2 focus:ring-emerald-500 transition text-gray-800 min-h-[150px]"
          />

          {!feedback ? (
            <div className="flex items-center gap-4 mt-6">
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
                onClick={submitAnswer}
                disabled={isSubmitting}
                whileTap={{ scale: 0.95 }}
                className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-500 text-white py-3 sm:py-4 rounded-2xl shadow-lg hover:opacity-90 transition font-semibold disabled:bg-gray-400 disabled:cursor-not-allowed"
              >
                {isSubmitting ? "Submitting..." : "Submit Answer"}
              </motion.button>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-6 bg-emerald-50 border border-emerald-200 p-5 rounded-2xl shadow-sm"
            >
              <p className="text-emerald-700 font-medium mb-4">{feedback}</p>
              <button
                onClick={handleNext}
                disabled={isFinishing}
                className="w-full bg-gradient-to-r from-emerald-600 to-teal-500 text-white py-3 rounded-xl shadow-md hover:opacity-90 transition flex items-center justify-center gap-1 font-semibold disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {isLastQuestion
                  ? (isFinishing ? "Submitting Interview..." : "Submit Interview")
                  : (
                    <>
                      Next Question <BsArrowRight size={18} />
                    </>
                  )}
              </button>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Step2Interview;

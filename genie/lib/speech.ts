"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { downsample, encodeWav, mergeChunks, rootMeanSquare } from "./audio";

const VOICE_LANG = "en-IN";
const SILENCE_AFTER_SPEECH_MS = 1300;
const NO_SPEECH_TIMEOUT_MS = 7000;
const MAX_RECORDING_MS = 30000;
const CALIBRATION_MS = 350;

export type RecorderState = "idle" | "recording" | "transcribing";

type Session = {
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  chunks: Float32Array[];
  startedAt: number;
  heardAt: number | null;
  lastVoiceAt: number;
  noiseFloor: number;
  finished: boolean;
};

function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone access is blocked. Allow it in your browser's site settings";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone found";
  if (name === "NotReadableError") return "Your microphone is busy in another app";
  return "Couldn't start the microphone. Please try again";
}

export function useVoiceRecorder({ onTranscript }: { onTranscript: (text: string) => void }) {
  const [supported] = useState(
    () => typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof window.AudioContext !== "undefined"
  );
  const [state, setState] = useState<RecorderState>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const session = useRef<Session | null>(null);
  const busy = useRef(false);
  const handler = useRef(onTranscript);

  useEffect(() => {
    handler.current = onTranscript;
  });

  const release = useCallback(() => {
    const current = session.current;
    if (!current) return;
    current.processor.onaudioprocess = null;
    current.processor.disconnect();
    current.source.disconnect();
    current.stream.getTracks().forEach((track) => track.stop());
    void current.context.close();
    session.current = null;
  }, []);

  const finish = useCallback(
    async (keep: boolean) => {
      const current = session.current;
      if (!current || current.finished) return;
      current.finished = true;
      const { chunks, heardAt } = current;
      const sampleRate = current.context.sampleRate;
      release();
      setLevel(0);
      if (!keep) {
        busy.current = false;
        setState("idle");
        return;
      }
      if (heardAt === null) {
        busy.current = false;
        setState("idle");
        setError("Didn't hear anything. Tap the mic and speak");
        return;
      }
      setState("transcribing");
      try {
        const wav = encodeWav(downsample(mergeChunks(chunks), sampleRate));
        const response = await fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav });
        const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Couldn't understand that recording. Please try again");
        const text = (data.text ?? "").trim();
        if (text) handler.current(text);
        else setError("Didn't catch that. Try again, a little closer to the mic");
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Couldn't understand that recording. Please try again");
      } finally {
        busy.current = false;
        setState("idle");
      }
    },
    [release]
  );

  const start = useCallback(async () => {
    if (!supported || busy.current) return;
    busy.current = true;
    setError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (caught) {
      busy.current = false;
      setError(micError(caught));
      return;
    }
    const context = new AudioContext();
    await context.resume().catch(() => undefined);
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const current: Session = {
      stream,
      context,
      source,
      processor,
      chunks: [],
      startedAt: performance.now(),
      heardAt: null,
      lastVoiceAt: 0,
      noiseFloor: 0.004,
      finished: false,
    };
    processor.onaudioprocess = (event) => {
      const samples = new Float32Array(event.inputBuffer.getChannelData(0));
      current.chunks.push(samples);
      const now = performance.now();
      const elapsed = now - current.startedAt;
      const energy = rootMeanSquare(samples);
      if (elapsed < CALIBRATION_MS) current.noiseFloor = Math.min(0.05, Math.max(current.noiseFloor, energy));
      const threshold = Math.max(0.015, current.noiseFloor * 2.5);
      if (elapsed >= CALIBRATION_MS && energy > threshold) {
        current.heardAt ??= now;
        current.lastVoiceAt = now;
      }
      setLevel(Math.min(1, energy / 0.12));
      setSeconds(Math.floor(elapsed / 1000));
      const pausedAfterSpeech = current.heardAt !== null && now - current.lastVoiceAt > SILENCE_AFTER_SPEECH_MS;
      const nothingSaid = current.heardAt === null && elapsed > NO_SPEECH_TIMEOUT_MS;
      if (pausedAfterSpeech || nothingSaid || elapsed > MAX_RECORDING_MS) void finish(true);
    };
    source.connect(processor);
    processor.connect(context.destination);
    session.current = current;
    setSeconds(0);
    setState("recording");
  }, [finish, supported]);

  const stop = useCallback(() => void finish(true), [finish]);
  const cancel = useCallback(() => void finish(false), [finish]);

  useEffect(() => () => release(), [release]);

  return { supported, state, level, seconds, error, start, stop, cancel };
}

export function speakableText(text: string): string {
  const cleaned = text
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/₹\s?(\d[\d,]*)/g, "$1 rupees")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/([.?!])\s*\./g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= 600) return cleaned;
  const cut = cleaned.slice(0, 600);
  const end = cut.lastIndexOf(". ");
  return end > 200 ? cut.slice(0, end + 1) : cut;
}

function voiceScore(voice: SpeechSynthesisVoice): number {
  const lang = voice.lang.replace("_", "-");
  const languageScore = lang === "hi-IN" ? 30 : lang === "en-IN" ? 28 : lang.startsWith("en") ? 10 : 0;
  const qualityScore = /natural|neural|online|premium|enhanced/i.test(voice.name) ? 20 : /google/i.test(voice.name) ? 12 : 0;
  return languageScore + qualityScore;
}

function pickVoice(): SpeechSynthesisVoice | null {
  const ranked = window.speechSynthesis
    .getVoices()
    .filter((voice) => voiceScore(voice) > 0)
    .sort((a, b) => voiceScore(b) - voiceScore(a));
  return ranked[0] ?? null;
}

const NATURAL_VOICE_TIMEOUT_MS = 9000;

function speakWithBrowser(text: string, onEnd: () => void): boolean {
  if (!("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? VOICE_LANG;
  utterance.rate = 1;
  utterance.volume = 1;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
  return true;
}

type OutputStatus = "idle" | "preparing" | "speaking";

export function useSpeechOutput() {
  const [supported] = useState(() => typeof window !== "undefined" && (typeof window.Audio !== "undefined" || "speechSynthesis" in window));
  const [status, setStatus] = useState<OutputStatus>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);

  const release = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => () => release(), [release]);

  const stop = useCallback(() => {
    runRef.current += 1;
    release();
    setStatus("idle");
  }, [release]);

  const speak = useCallback(
    async (text: string) => {
      const spoken = speakableText(text);
      if (!supported || !spoken) return;
      release();
      runRef.current += 1;
      const run = runRef.current;
      const current = () => runRef.current === run;
      const finished = () => {
        if (current()) setStatus("idle");
      };
      const fallback = () => {
        if (!current()) return;
        release();
        setStatus(speakWithBrowser(spoken, finished) ? "speaking" : "idle");
      };
      setStatus("preparing");
      const controller = new AbortController();
      abortRef.current = controller;
      const timer = window.setTimeout(() => controller.abort(), NATURAL_VOICE_TIMEOUT_MS);
      try {
        const response = await fetch("/api/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: spoken }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("natural voice unavailable");
        const blob = await response.blob();
        if (!current()) return;
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const audio = new Audio(url);
        audio.volume = 1;
        audio.onended = finished;
        audio.onerror = fallback;
        audioRef.current = audio;
        await audio.play();
        if (current()) setStatus("speaking");
      } catch {
        fallback();
      } finally {
        window.clearTimeout(timer);
      }
    },
    [release, supported]
  );

  return { supported, preparing: status === "preparing", speaking: status === "speaking", speak, stop };
}

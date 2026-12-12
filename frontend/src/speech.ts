import { api } from "./api";
import type { Language } from "./api";

let generation = 0;
let currentAudio: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
let stopCurrentPlayback: (() => void) | null = null;
let currentRequest: AbortController | null = null;

// Bounded in-memory LRU cache for synthesized local Piper WAV blobs (short phrases <= 160 chars).
// Privacy-safe: strictly volatile in-RAM per session, never written to localStorage/IndexedDB.
const TTS_CACHE_LIMIT = 80;
const ttsBlobCache = new Map<string, Blob>();

function getCachedBlob(language: Language, chunk: string): Blob | undefined {
  if (chunk.length > 160) return undefined;
  const key = `${language}:${chunk}`;
  const hit = ttsBlobCache.get(key);
  if (!hit) return undefined;
  ttsBlobCache.delete(key);
  ttsBlobCache.set(key, hit);
  return hit;
}

function putCachedBlob(language: Language, chunk: string, blob: Blob): void {
  if (chunk.length > 160 || blob.size === 0) return;
  const key = `${language}:${chunk}`;
  if (ttsBlobCache.has(key)) ttsBlobCache.delete(key);
  ttsBlobCache.set(key, blob);
  if (ttsBlobCache.size > TTS_CACHE_LIMIT) {
    const oldest = ttsBlobCache.keys().next().value;
    if (oldest !== undefined) ttsBlobCache.delete(oldest);
  }
}

export function clearSpeechCache(): void {
  ttsBlobCache.clear();
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(1.5, rate));
}

export function applyPitchPreservedRate(audio: HTMLAudioElement, rate: number): void {
  const safeRate = clampRate(rate);
  const extended = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  extended.preservesPitch = true;
  extended.mozPreservesPitch = true;
  extended.webkitPreservesPitch = true;
  audio.defaultPlaybackRate = safeRate;
  audio.playbackRate = safeRate;
}

function releaseAudio(audio: HTMLAudioElement, objectUrl: string): void {
  audio.onended = null;
  audio.onerror = null;
  audio.onplaying = null;
  audio.pause();
  if (currentAudio === audio) currentAudio = null;
  if (currentObjectUrl === objectUrl) {
    URL.revokeObjectURL(objectUrl);
    currentObjectUrl = null;
  }
}

export function cancelSpeech(): void {
  generation += 1;
  currentRequest?.abort();
  currentRequest = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  const stop = stopCurrentPlayback;
  stopCurrentPlayback = null;
  stop?.();
}

export type SpeechTelemetryCallbacks = {
  onSynthStart?: (cacheHit: boolean) => void;
  onSynthDone?: (cacheHit: boolean) => void;
  onPlayStart?: () => void;
  onFirstAudio?: () => void;
};

type SpeechOptions = {
  device?: boolean;
  onStart?: () => void;
  telemetry?: SpeechTelemetryCallbacks;
};

export function splitSpeechChunks(text: string, maxChars = 320): string[] {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const cap = Math.max(40, Math.min(460, maxChars));
  if (normalized.length <= cap) return [normalized];

  const chunks: string[] = [];
  const paragraphs = normalized.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  for (const para of paragraphs) {
    if (para.length <= cap) {
      chunks.push(para);
      continue;
    }
    const sentences = para.split(/(?<=[.!?])\s+/).filter(Boolean);
    let current = "";
    const flush = () => {
      if (current.trim()) chunks.push(current.trim());
      current = "";
    };
    for (const sentence of sentences) {
      if (sentence.length <= cap) {
        if (!current) {
          current = sentence;
        } else if (current.length + 1 + sentence.length <= cap) {
          current = `${current} ${sentence}`;
        } else {
          flush();
          current = sentence;
        }
        continue;
      }
      flush();
      const clauses = sentence.split(/(?<=,|;)\s+/).filter(Boolean);
      for (const clause of clauses) {
        if (clause.length <= cap) {
          if (!current) current = clause;
          else if (current.length + 1 + clause.length <= cap) current = `${current} ${clause}`;
          else {
            flush();
            current = clause;
          }
          continue;
        }
        flush();
        const words = clause.split(/\s+/).filter(Boolean);
        for (const word of words) {
          if (word.length > cap) {
            flush();
            for (let i = 0; i < word.length; i += cap) {
              chunks.push(word.slice(i, i + cap));
            }
          } else if (!current) {
            current = word;
          } else if (current.length + 1 + word.length <= cap) {
            current = `${current} ${word}`;
          } else {
            flush();
            current = word;
          }
        }
      }
    }
    flush();
  }
  return chunks;
}

async function speakSingleChunk(
  chunk: string,
  language: Language,
  safeRate: number,
  requestId: number,
  options: SpeechOptions,
  notifyStart: boolean,
): Promise<void> {
  if (requestId !== generation) return;

  let audioBlob: Blob | undefined;
  if (language === "vi" || options.device) {
    const cached = getCachedBlob(language, chunk);
    if (cached) {
      if (notifyStart) {
        options.telemetry?.onSynthStart?.(true);
        options.telemetry?.onSynthDone?.(true);
      }
      audioBlob = cached;
    } else {
      if (notifyStart) options.telemetry?.onSynthStart?.(false);
      const controller = new AbortController();
      currentRequest = controller;
      try {
        audioBlob = await api.synthesizeSpeech(chunk, options.device, controller.signal, language);
        if (audioBlob) {
          putCachedBlob(language, chunk, audioBlob);
        }
        if (notifyStart) options.telemetry?.onSynthDone?.(false);
      } catch (reason) {
        if (requestId !== generation) return;
        if (language === "vi") throw reason;
      } finally {
        if (currentRequest === controller) currentRequest = null;
      }
      if (requestId !== generation) return;
    }
  }

  if (audioBlob) {
    const objectUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(objectUrl);
    applyPitchPreservedRate(audio, safeRate);
    currentAudio = audio;
    currentObjectUrl = objectUrl;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let firstAudioFired = false;
      const fireFirstAudio = () => {
        if (firstAudioFired || requestId !== generation) return;
        firstAudioFired = true;
        if (notifyStart) {
          options.telemetry?.onFirstAudio?.();
          options.onStart?.();
        }
      };
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        releaseAudio(audio, objectUrl);
        if (stopCurrentPlayback === stop) stopCurrentPlayback = null;
        if (requestId !== generation) {
          resolve();
          return;
        }
        if (error) reject(error);
        else resolve();
      };
      const stop = () => finish();
      stopCurrentPlayback = stop;
      audio.onplaying = fireFirstAudio;
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error("Không thể phát giọng đọc."));
      if (notifyStart) options.telemetry?.onPlayStart?.();
      void audio.play().then(() => {
        fireFirstAudio();
      }, (reason: unknown) => {
        finish(reason instanceof Error ? reason : new Error("Không thể phát giọng đọc."));
      });
    });
    return;
  }

  if (!("speechSynthesis" in window)) {
    throw new Error("Thiết bị này chưa hỗ trợ giọng đọc.");
  }

  const speech = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(chunk);
  utterance.lang = "en-US";
  utterance.rate = safeRate;
  const voices = speech.getVoices().filter((voice) => !options.device || voice.localService);
  utterance.voice =
    voices.find((voice) => voice.lang.toLowerCase() === "en-us") ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en-")) ??
    null;
  if (options.device && !utterance.voice) throw new Error("Thiết bị chưa có giọng Anh cục bộ.");

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (stopCurrentPlayback === stop) stopCurrentPlayback = null;
      if (requestId !== generation) {
        resolve();
        return;
      }
      if (error) reject(error);
      else resolve();
    };
    const stop = () => finish();
    stopCurrentPlayback = stop;
    utterance.onstart = () => {
      if (notifyStart && requestId === generation) {
        options.telemetry?.onFirstAudio?.();
        options.onStart?.();
      }
    };
    utterance.onend = () => finish();
    utterance.onerror = () => finish(new Error("Could not play the English voice."));
    if (notifyStart) options.telemetry?.onPlayStart?.();
    speech.speak(utterance);
  });
}

export async function speakText(text: string, language: Language, rate: number, options: SpeechOptions = {}): Promise<void> {
  cancelSpeech();
  const requestId = generation;
  const safeRate = clampRate(rate);
  const chunks = splitSpeechChunks(text, 320);
  if (!chunks.length) return;
  for (let i = 0; i < chunks.length; i += 1) {
    if (requestId !== generation) return;
    await speakSingleChunk(chunks[i], language, safeRate, requestId, options, i === 0);
  }
}

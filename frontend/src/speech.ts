import { api } from "./api";
import type { Language } from "./api";

let generation = 0;
let currentAudio: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
let stopCurrentPlayback: (() => void) | null = null;
let currentRequest: AbortController | null = null;

function releaseAudio(audio: HTMLAudioElement, objectUrl: string): void {
  audio.onended = null;
  audio.onerror = null;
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

type SpeechOptions = {
  device?: boolean;
  onStart?: () => void;
};

export async function speakText(text: string, language: Language, rate: number, options: SpeechOptions = {}): Promise<void> {
  cancelSpeech();
  const requestId = generation;

  let audioBlob: Blob | undefined;
  if (language === "vi" || options.device) {
    const controller = new AbortController();
    currentRequest = controller;
    try {
      audioBlob = await api.synthesizeSpeech(text, options.device, controller.signal, language);
    } catch (reason) {
      if (requestId !== generation) return;
      if (language === "vi") throw reason;
    } finally {
      if (currentRequest === controller) currentRequest = null;
    }
    if (requestId !== generation) return;
  }

  if (audioBlob) {
    const objectUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(objectUrl);
    audio.playbackRate = rate;
    currentAudio = audio;
    currentObjectUrl = objectUrl;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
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
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error("Không thể phát giọng đọc."));
      void audio.play().then(() => {
        if (requestId === generation) options.onStart?.();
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
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = rate;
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
      if (requestId === generation) options.onStart?.();
    };
    utterance.onend = () => finish();
    utterance.onerror = () => finish(new Error("Could not play the English voice."));
    speech.speak(utterance);
  });
}

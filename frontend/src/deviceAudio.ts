import { api, type Language } from "./api";
import { encodeMonoWav } from "./audio";
import { applyPitchPreservedRate, cancelSpeech, speakText, type SpeechTelemetryCallbacks } from "./speech";

type ClipIndex = Record<Language, { sampleRate: number; clips: Record<string, [number, number]> }>;
type VoicePart = { text: string; clip?: string };
type StartCallback = () => void;

export type PlayTelemetryHooks = SpeechTelemetryCallbacks & {
  onEngineReady?: (clipHit: boolean) => void;
};

type EveAndroidBridgeApi = {
  getMicStatus: (token: string) => string;
  requestMicPermission: (token: string) => boolean;
  openAppSettings: (token: string) => boolean;
  startRecording: (token: string, maxMs: number, requestId: string) => string;
  stopRecording: (token: string) => boolean;
  cancelRecording: (token: string) => boolean;
};

declare global {
  interface Window {
    EveAndroidBridge?: EveAndroidBridgeApi;
    __EVE_ANDROID_TOKEN__?: string;
    __EVE_ANDROID_NATIVE_AUDIO__?: boolean;
  }
}

export type NativeAudioErrorCode =
  | "permission_denied"
  | "permanently_denied"
  | "mic_muted"
  | "bridge_unavailable"
  | "mic_busy"
  | "too_short"
  | "no_audio"
  | "audio_init_failed"
  | "stt_unavailable"
  | "stt_failed"
  | "unclear_speech"
  | "unsupported";

export class NativeAudioError extends Error {
  constructor(readonly code: NativeAudioErrorCode, message: string) {
    super(message);
    this.name = "NativeAudioError";
  }
}

export type NativeMicStatus = {
  permission: "granted" | "prompt" | "permanently_denied";
  granted: boolean;
  permanentlyDenied: boolean;
  shouldShowRationale: boolean;
  muted: boolean;
  recording: boolean;
  native: boolean;
};

let activeMicCount = 0;

function setMicActive(active: boolean) {
  activeMicCount = active ? activeMicCount + 1 : Math.max(0, activeMicCount - 1);
  document.dispatchEvent(new CustomEvent("eve-mic-active", { detail: { active: activeMicCount > 0 } }));
}

export function isMicrophoneActive(): boolean {
  return activeMicCount > 0;
}

export function isAndroidNativeBridgeAvailable(): boolean {
  return Boolean(window.EveAndroidBridge && window.__EVE_ANDROID_TOKEN__);
}

export function hasMicrophoneSupport(): boolean {
  return isAndroidNativeBridgeAvailable() || Boolean(navigator.mediaDevices?.getUserMedia);
}

export function getNativeMicStatus(): NativeMicStatus | null {
  if (!isAndroidNativeBridgeAvailable()) return null;
  try {
    const raw = window.EveAndroidBridge!.getMicStatus(window.__EVE_ANDROID_TOKEN__!);
    const parsed = JSON.parse(raw || "{}") as {
      ok?: boolean;
      permission?: string;
      status?: string;
      granted?: boolean;
      permanentlyDenied?: boolean;
      shouldShowRationale?: boolean;
      muted?: boolean;
      recording?: boolean;
    };
    if (parsed.ok === false) return null;
    const rawPerm = parsed.permission || parsed.status || (parsed.granted ? "granted" : parsed.permanentlyDenied ? "permanently_denied" : "prompt");
    const permission: NativeMicStatus["permission"] =
      rawPerm === "granted" ? "granted" : rawPerm === "permanently_denied" ? "permanently_denied" : "prompt";
    const granted = parsed.granted === true || permission === "granted";
    const permanentlyDenied = !granted && (parsed.permanentlyDenied === true || permission === "permanently_denied");
    return {
      permission,
      granted,
      permanentlyDenied,
      shouldShowRationale: Boolean(parsed.shouldShowRationale),
      muted: Boolean(parsed.muted),
      recording: Boolean(parsed.recording),
      native: true,
    };
  } catch {
    return null;
  }
}

export function openAndroidAppSettings(): boolean {
  if (!isAndroidNativeBridgeAvailable()) return false;
  try {
    return window.EveAndroidBridge!.openAppSettings(window.__EVE_ANDROID_TOKEN__!);
  } catch {
    return false;
  }
}

function normalizeNativeCode(raw?: string): NativeAudioErrorCode {
  switch (raw) {
    case "permission_denied":
      return "permission_denied";
    case "permanently_denied":
      return "permanently_denied";
    case "mic_muted":
      return "mic_muted";
    case "unauthorized":
    case "bridge_unavailable":
      return "bridge_unavailable";
    case "mic_busy":
    case "already_recording":
    case "audio_focus_denied":
      return "mic_busy";
    case "too_short":
      return "too_short";
    case "no_audio":
      return "no_audio";
    case "stt_unavailable":
      return "stt_unavailable";
    case "stt_failed":
      return "stt_failed";
    case "unclear_speech":
      return "unclear_speech";
    case "unsupported":
    case "hardware_unavailable":
      return "unsupported";
    default:
      return "audio_init_failed";
  }
}

function friendlyMicMessage(code: NativeAudioErrorCode, vi: boolean): string {
  switch (code) {
    case "permanently_denied":
      return vi
        ? "Quyền Micro đang bị tắt trong Cài đặt Android. Phụ huynh mở Cài đặt ứng dụng và bật Micro cho EVE nhé."
        : "Microphone permission is blocked in Android Settings. Please open App Settings to allow microphone access.";
    case "permission_denied":
      return vi
        ? "EVE cần quyền Micro để nghe giọng con. Con vẫn có thể nghe mẫu hoặc dùng thẻ AAC bất cứ lúc nào."
        : "EVE needs microphone permission to hear you. You can still listen or use AAC cards anytime.";
    case "mic_muted":
      return vi
        ? "Micro của điện thoại đang bị tắt tiếng trong cài đặt nhanh Android. Hãy bật lại micro rồi thử nói nhé."
        : "The device microphone is muted in Android Privacy controls. Turn microphone access back on and try again.";
    case "bridge_unavailable":
      return vi
        ? "Kết nối micro trên máy đang khởi động lại. Con đợi một chút rồi chạm micro lại nhé."
        : "The device microphone bridge is restarting. Please wait a moment and tap the microphone again.";
    case "mic_busy":
      return vi
        ? "Micro đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng kia rồi thử lại nhé."
        : "The microphone is being used by another app. Close it and try again.";
    case "too_short":
      return vi
        ? "Con nói hơi nhanh nên EVE chưa kịp nghe. Con bấm giữ lâu hơn một chút rồi nói lại nhé."
        : "That was a bit too short. Try speaking a little longer.";
    case "no_audio":
      return vi
        ? "EVE chưa nhận được âm thanh từ micro. Con nói gần điện thoại hơn một chút nhé."
        : "No sound reached the microphone. Try speaking a little closer to the phone.";
    case "stt_unavailable":
      return vi
        ? "Bộ nhận dạng giọng nói cục bộ trên máy chưa sẵn sàng. Con vẫn có thể dùng thẻ AAC hoàn toàn bình thường nhé."
        : "Local speech recognition on this device is not ready yet. You can keep using AAC cards.";
    case "stt_failed":
      return vi
        ? "EVE chưa xử lý xong câu nói vừa rồi trên máy. Con thử nói lại nhẹ nhàng nhé."
        : "EVE couldn't process that recording on the device. Please try speaking again.";
    case "unclear_speech":
      return vi
        ? "EVE chưa nghe rõ câu nói. Con thử nói lại chậm hơn một chút hoặc dùng thẻ AAC nhé."
        : "EVE didn't catch that clearly. Try again slowly or use AAC cards.";
    case "unsupported":
      return vi
        ? "Thiết bị chưa hỗ trợ thu âm micro. Con dùng thẻ AAC để giao tiếp nhé."
        : "Microphone recording is unavailable on this device. Please use AAC cards.";
    default:
      return vi
        ? "EVE chưa mở được micro lúc này. Con thử chạm lại hoặc dùng thẻ AAC nhé."
        : "EVE couldn't start the microphone right now. Please try again or use AAC cards.";
  }
}

export function formatMicrophoneError(reason: unknown, language: Language): {
  code: NativeAudioErrorCode;
  message: string;
  canOpenSettings: boolean;
} {
  const vi = language === "vi";
  if (reason instanceof NativeAudioError) {
    return {
      code: reason.code,
      message: friendlyMicMessage(reason.code, vi),
      canOpenSettings: (reason.code === "permanently_denied" || reason.code === "permission_denied") && isAndroidNativeBridgeAvailable(),
    };
  }
  if (reason instanceof DOMException && (reason.name === "NotAllowedError" || reason.name === "PermissionDeniedError")) {
    return {
      code: "permission_denied",
      message: friendlyMicMessage("permission_denied", vi),
      canOpenSettings: isAndroidNativeBridgeAvailable(),
    };
  }
  if (reason && typeof reason === "object" && "status" in reason) {
    const status = Number((reason as { status?: unknown }).status);
    if (status === 503) {
      return { code: "stt_unavailable", message: friendlyMicMessage("stt_unavailable", vi), canOpenSettings: false };
    }
    if (status >= 400) {
      return { code: "stt_failed", message: friendlyMicMessage("stt_failed", vi), canOpenSettings: false };
    }
  }
  return { code: "audio_init_failed", message: friendlyMicMessage("audio_init_failed", vi), canOpenSettings: false };
}

function base64ToBlob(b64: string, mime = "audio/wav"): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export class DeviceAudio {
  private context?: AudioContext;
  private index?: Promise<ClipIndex>;
  private readonly rawAudio = new Map<Language, Promise<ArrayBuffer>>();
  private readonly buffers = new Map<Language, Promise<AudioBuffer>>();
  private generation = 0;
  private stopPlayback?: () => void;

  /**
   * Preloads bundled clip index and WAV audio bytes in the background at app startup
   * so first-tap audio plays with minimal latency instead of stalling on network/decode.
   */
  async prewarm(language: Language): Promise<void> {
    this.ensureClipIndex();
    this.ensureRawAudio(language);
    try {
      await Promise.all([this.index, this.rawAudio.get(language)]);
      if (this.context && this.context.state !== "closed") {
        await this.ensureDecodedBuffer(language, this.context);
      }
    } catch {
      // Non-fatal: dynamic Piper TTS remains available as fallback.
    }
  }

  private ensureClipIndex(): Promise<ClipIndex> {
    this.index ??= fetch(`${import.meta.env.BASE_URL}voice/clips.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Không tải được danh mục giọng.");
        return response.json() as Promise<ClipIndex>;
      })
      .catch((error) => {
        this.index = undefined;
        throw error;
      });
    return this.index;
  }

  private ensureRawAudio(language: Language): Promise<ArrayBuffer> {
    let pending = this.rawAudio.get(language);
    if (!pending) {
      pending = fetch(`${import.meta.env.BASE_URL}voice/${language}.wav`)
        .then((response) => {
          if (!response.ok) throw new Error("Không tải được âm thanh.");
          return response.arrayBuffer();
        })
        .catch((error) => {
          this.rawAudio.delete(language);
          throw error;
        });
      this.rawAudio.set(language, pending);
    }
    return pending;
  }

  private ensureDecodedBuffer(language: Language, context: AudioContext): Promise<AudioBuffer> {
    let pending = this.buffers.get(language);
    if (!pending) {
      pending = this.ensureRawAudio(language)
        .then((binary) => context.decodeAudioData(binary.slice(0)))
        .catch((error) => {
          this.buffers.delete(language);
          throw error;
        });
      this.buffers.set(language, pending);
    }
    return pending;
  }

  stop() {
    this.generation += 1;
    this.stopPlayback?.();
    this.stopPlayback = undefined;
    cancelSpeech();
  }

  close() {
    this.stop();
    if (this.context && this.context.state !== "closed") void this.context.close().catch(() => undefined);
    this.context = undefined;
    this.buffers.clear();
    this.rawAudio.clear();
    this.index = undefined;
  }

  async play(
    parts: VoicePart[],
    language: Language,
    rate: number,
    onStart?: StartCallback,
    telemetry?: PlayTelemetryHooks,
  ) {
    this.stop();
    const current = this.generation;
    const safeRate = Math.max(0.5, Math.min(1.5, Number.isFinite(rate) ? rate : 1));
    if (parts.length > 0 && parts.every((part) => part.clip)) {
      try {
        await this.playClips(parts.map((part) => part.clip!), language, safeRate, current, onStart, telemetry);
        return;
      } catch {
        if (current !== this.generation) return;
      }
    }
    if (current === this.generation) {
      const joined = parts
        .map((part) => part.text.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+([,.!?])/g, "$1")
        .replace(/\s*↵\s*/g, "\n");
      if (!joined) return;
      telemetry?.onEngineReady?.(false);
      await speakText(joined, language, safeRate, { device: true, onStart, telemetry });
    }
  }

  async playRecording(blob: Blob) {
    this.stop();
    const current = this.generation;
    const context = this.context ??= new AudioContext();
    const [buffer] = await Promise.all([blob.arrayBuffer().then((data) => context.decodeAudioData(data)), context.resume()]);
    if (current !== this.generation) return;
    await new Promise<void>((resolve) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const finish = () => {
        source.onended = null;
        source.disconnect();
        this.stopPlayback = undefined;
        resolve();
      };
      source.onended = finish;
      this.stopPlayback = () => { try { source.stop(); } catch { /* already stopped */ } finish(); };
      source.start();
    });
  }

  private async playBlobPitchPreserved(
    blob: Blob,
    rate: number,
    current: number,
    onStart?: StartCallback,
    telemetry?: PlayTelemetryHooks,
  ) {
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(objectUrl);
    applyPitchPreservedRate(audio, rate);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let startedFired = false;
      const fireStart = () => {
        if (startedFired || current !== this.generation) return;
        startedFired = true;
        telemetry?.onFirstAudio?.();
        onStart?.();
      };
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        audio.onplaying = null;
        audio.pause();
        URL.revokeObjectURL(objectUrl);
        this.stopPlayback = undefined;
        if (current !== this.generation) { resolve(); return; }
        if (err) reject(err);
        else resolve();
      };
      audio.onplaying = fireStart;
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error("Không thể phát đoạn giọng."));
      this.stopPlayback = () => finish();
      telemetry?.onPlayStart?.();
      void audio.play().then(() => {
        fireStart();
      }, (reason: unknown) => {
        finish(reason instanceof Error ? reason : new Error("Không thể phát đoạn giọng."));
      });
    });
  }

  private async playClips(
    ids: string[],
    language: Language,
    rate: number,
    current: number,
    onStart?: StartCallback,
    telemetry?: PlayTelemetryHooks,
  ) {
    const context = this.context ??= new AudioContext();
    const resume = context.resume();
    const [index, buffer] = await Promise.all([
      this.ensureClipIndex(),
      this.ensureDecodedBuffer(language, context),
      resume,
    ]);
    const voice = index[language];
    const clips = ids.map((id) => voice.clips[id]);
    if (clips.some((clip) => {
      if (!clip) return true;
      const [offset, samples] = clip;
      return !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(samples) || samples <= 0
        || (offset + samples) / voice.sampleRate > buffer.duration + 1 / buffer.sampleRate;
    })) throw new Error("Đoạn giọng không hợp lệ.");
    telemetry?.onEngineReady?.(true);

    // When speed != 1.0, batch clips into small chunks (12 clips/batch) so even 500–1,000 card
    // sentences stay bounded in RAM, preserve pitch cleanly, and respect instant stop().
    if (Math.abs(rate - 1) > 0.01) {
      const channel = buffer.getChannelData(0);
      const scale = buffer.sampleRate / voice.sampleRate;
      const batchSize = 12;
      let started = false;
      for (let startIdx = 0; startIdx < clips.length; startIdx += batchSize) {
        if (current !== this.generation) return;
        const slice = clips.slice(startIdx, startIdx + batchSize);
        const segments: Float32Array[] = [];
        for (const [offset, samples] of slice) {
          const start = Math.max(0, Math.floor(offset * scale));
          const end = Math.min(channel.length, Math.floor((offset + samples) * scale));
          if (end > start) segments.push(channel.slice(start, end));
        }
        if (!segments.length) continue;
        const wavBlob = encodeMonoWav(segments, buffer.sampleRate);
        if (current !== this.generation) return;
        const isFirst = !started;
        const notify = isFirst ? () => { started = true; onStart?.(); } : undefined;
        await this.playBlobPitchPreserved(wavBlob, rate, current, notify, isFirst ? telemetry : undefined);
      }
      return;
    }

    for (const [clipIdx, [offset, samples]] of clips.entries()) {
      if (current !== this.generation) return;
      await new Promise<void>((resolve) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 1;
        source.connect(context.destination);
        const finish = () => {
          source.onended = null;
          source.disconnect();
          this.stopPlayback = undefined;
          resolve();
        };
        source.onended = finish;
        this.stopPlayback = () => { try { source.stop(); } catch { /* ignore */ } finish(); };
        if (clipIdx === 0) telemetry?.onPlayStart?.();
        source.start(0, offset / voice.sampleRate, samples / voice.sampleRate);
        if (clipIdx === 0) {
          telemetry?.onFirstAudio?.();
          onStart?.();
        }
      });
    }
  }
}

export type ActiveMicrophone = {
  stop: () => void;
  capture: () => Blob | null | Promise<Blob | null>;
  recognize: (language: Language) => Promise<string>;
};

async function startAndroidNativeMicrophone(signal: AbortSignal, onTimeout: () => void): Promise<ActiveMicrophone> {
  const bridge = window.EveAndroidBridge;
  const token = window.__EVE_ANDROID_TOKEN__;
  if (!bridge || !token) {
    throw new NativeAudioError("bridge_unavailable", "Android native audio bridge unavailable.");
  }

  // Step 1: Check live Android RECORD_AUDIO permission & system mute state cleanly
  const status = getNativeMicStatus();
  if (!status) {
    throw new NativeAudioError("bridge_unavailable", "Could not read Android microphone status.");
  }
  if (!status.granted) {
    const permGranted = await new Promise<boolean>((resolve, reject) => {
      if (signal.aborted) { reject(new DOMException("Canceled", "AbortError")); return; }
      const onPerm = (ev: Event) => {
        cleanup();
        const detail = (ev as CustomEvent<{
          status?: string;
          permission?: string;
          granted?: boolean;
          permanentlyDenied?: boolean;
        }>).detail;
        const isGranted = detail?.granted === true || detail?.status === "granted" || detail?.permission === "granted";
        const isPermanent = detail?.permanentlyDenied === true || detail?.status === "permanently_denied" || detail?.permission === "permanently_denied";
        if (isGranted) resolve(true);
        else reject(new NativeAudioError(isPermanent ? "permanently_denied" : "permission_denied", "Microphone permission denied."));
      };
      const onAbort = () => { cleanup(); reject(new DOMException("Canceled", "AbortError")); };
      const timer = window.setTimeout(() => { cleanup(); reject(new NativeAudioError("permission_denied", "Permission timeout")); }, 45_000);
      const cleanup = () => {
        window.clearTimeout(timer);
        document.removeEventListener("eve-native-mic-permission", onPerm);
        signal.removeEventListener("abort", onAbort);
      };
      document.addEventListener("eve-native-mic-permission", onPerm);
      signal.addEventListener("abort", onAbort, { once: true });
      const requested = bridge.requestMicPermission(token);
      if (!requested) {
        cleanup();
        reject(new NativeAudioError("bridge_unavailable", "Bridge rejected permission request."));
      }
    });
    if (!permGranted || signal.aborted) throw new DOMException("Canceled", "AbortError");
  }

  const refreshed = getNativeMicStatus();
  if (refreshed?.muted) {
    throw new NativeAudioError("mic_muted", "System microphone is muted.");
  }
  if (refreshed?.recording) {
    throw new NativeAudioError("mic_busy", "Microphone is already recording.");
  }

  // Step 2: Start Kotlin AudioRecord (16 kHz mono 16-bit PCM, explicit 8000ms max duration)
  const requestId = crypto.randomUUID();
  const startRaw = bridge.startRecording(token, 8_000, requestId);
  const startRes = JSON.parse(startRaw || "{}") as { ok?: boolean; code?: string; error?: string; message?: string };
  if (!startRes.ok) {
    const code = normalizeNativeCode(startRes.code || startRes.error);
    throw new NativeAudioError(code, startRes.message || `Native mic failed: ${code}`);
  }

  setMicActive(true);
  let closed = false;
  let micReleased = false;
  let capturedBlob: Blob | null = null;
  let pendingResolve: ((blob: Blob | null) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;
  let errorResult: NativeAudioError | null = null;

  const releaseMicFlag = () => {
    if (!micReleased) {
      micReleased = true;
      setMicActive(false);
    }
  };

  const onDone = (ev: Event) => {
    const detail = (ev as CustomEvent<{ requestId?: string; wavBase64?: string; durationMs?: number; autoStopped?: boolean }>).detail;
    if (detail?.requestId !== requestId) return;
    const blob = detail?.wavBase64 ? base64ToBlob(detail.wavBase64, "audio/wav") : null;
    capturedBlob = blob;
    const autoStopped = Boolean(detail?.autoStopped);
    cleanupListeners();
    releaseMicFlag();
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      pendingReject = null;
      resolve(blob);
    } else if (autoStopped) {
      onTimeout();
    }
  };

  const onError = (ev: Event) => {
    const detail = (ev as CustomEvent<{ requestId?: string; code?: string; error?: string; message?: string }>).detail;
    if (detail?.requestId !== requestId) return;
    const code = normalizeNativeCode(detail?.code || detail?.error);
    const err = new NativeAudioError(code, detail?.message || code);
    errorResult = err;
    cleanupListeners();
    releaseMicFlag();
    if (pendingReject) {
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      reject(err);
    } else if (!closed) {
      onTimeout();
    }
  };

  const cleanupListeners = () => {
    document.removeEventListener("eve-native-audio-done", onDone);
    document.removeEventListener("eve-native-audio-error", onError);
    signal.removeEventListener("abort", onAbort);
  };

  const onAbort = () => {
    stop();
  };

  const stop = () => {
    if (closed) return;
    closed = true;
    cleanupListeners();
    releaseMicFlag();
    try { bridge.cancelRecording(token); } catch { /* ignore */ }
    if (pendingReject) {
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      reject(new DOMException("Canceled", "AbortError"));
    }
  };

  document.addEventListener("eve-native-audio-done", onDone);
  document.addEventListener("eve-native-audio-error", onError);
  signal.addEventListener("abort", onAbort, { once: true });

  const capture = async (): Promise<Blob | null> => {
    if (errorResult) {
      throw errorResult;
    }
    if (capturedBlob) return capturedBlob;
    if (closed) return null;
    return await new Promise<Blob | null>((resolve, reject) => {
      pendingResolve = resolve;
      pendingReject = reject;
      const safetyTimer = window.setTimeout(() => {
        cleanupListeners();
        releaseMicFlag();
        resolve(capturedBlob);
      }, 4_000);
      const wrapResolve = pendingResolve;
      pendingResolve = (blob) => { window.clearTimeout(safetyTimer); wrapResolve(blob); };
      const wrapReject = pendingReject;
      pendingReject = (err) => { window.clearTimeout(safetyTimer); wrapReject(err); };
      try {
        bridge.stopRecording(token);
      } catch {
        window.clearTimeout(safetyTimer);
        releaseMicFlag();
        resolve(null);
      }
    });
  };

  return {
    stop,
    capture,
    async recognize(language: Language) {
      const audio = await capture();
      if (!audio) throw new NativeAudioError("no_audio", "No audio captured.");
      try {
        const reply = await api.transcribeDeviceSpeech(audio, language, signal);
        return reply.text;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        const formatted = formatMicrophoneError(err, language);
        throw new NativeAudioError(
          formatted.code === "stt_unavailable" ? "stt_unavailable" : "stt_failed",
          formatted.message,
        );
      }
    },
  };
}

export async function startMicrophone(signal: AbortSignal, onTimeout: () => void): Promise<ActiveMicrophone> {
  if (isAndroidNativeBridgeAvailable()) {
    return startAndroidNativeMicrophone(signal, onTimeout);
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new NativeAudioError("unsupported", "Thiết bị chưa hỗ trợ micro.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) {
    stopTracks();
    throw new DOMException("Canceled", "AbortError");
  }

  let context: AudioContext | undefined;
  let timer: number | undefined;
  let closed = false;
  const chunks: Float32Array[] = [];
  let frames = 0;
  setMicActive(true);
  const stop = () => {
    if (closed) return;
    closed = true;
    setMicActive(false);
    window.clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    stopTracks();
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    const audioContext = context = new AudioContext();
    await audioContext.resume();
    if (signal.aborted) throw new DOMException("Canceled", "AbortError");
    const source = audioContext.createMediaStreamSource(stream);
    const processor = audioContext.createScriptProcessor(4096, 1, 1);
    const monitor = audioContext.createGain();
    monitor.gain.value = 0;
    source.connect(processor);
    processor.connect(monitor);
    monitor.connect(audioContext.destination);
    const limit = audioContext.sampleRate * 8;
    processor.onaudioprocess = (event) => {
      if (closed) return;
      const input = event.inputBuffer.getChannelData(0);
      const chunk = input.slice(0, Math.min(input.length, limit - frames));
      chunks.push(chunk);
      frames += chunk.length;
      if (frames >= limit) onTimeout();
    };
    timer = window.setTimeout(onTimeout, 8_000);
    const capture = () => {
      stop();
      if (frames === 0) throw new NativeAudioError("no_audio", "No audio captured.");
      if (frames < audioContext.sampleRate * 0.3) throw new NativeAudioError("too_short", "Recording too short.");
      return encodeMonoWav(chunks, audioContext.sampleRate);
    };
    return {
      stop,
      capture,
      async recognize(language: Language) {
        const audio = capture();
        if (!audio) throw new NativeAudioError("no_audio", "No audio captured.");
        try {
          const reply = await api.transcribeDeviceSpeech(audio, language, signal);
          return reply.text;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") throw err;
          const formatted = formatMicrophoneError(err, language);
          throw new NativeAudioError(
            formatted.code === "stt_unavailable" ? "stt_unavailable" : "stt_failed",
            formatted.message,
          );
        }
      },
    };
  } catch (error) {
    stop();
    throw error;
  }
}

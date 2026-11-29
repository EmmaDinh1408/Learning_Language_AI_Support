import { api, type Language } from "./api";
import { encodeMonoWav } from "./audio";
import { cancelSpeech, speakText } from "./speech";

type ClipIndex = Record<Language, { sampleRate: number; clips: Record<string, [number, number]> }>;
type VoicePart = { text: string; clip?: string };
type StartCallback = () => void;

export class DeviceAudio {
  private context?: AudioContext;
  private index?: Promise<ClipIndex>;
  private readonly buffers = new Map<Language, Promise<AudioBuffer>>();
  private generation = 0;
  private stopPlayback?: () => void;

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
    this.index = undefined;
  }

  async play(parts: VoicePart[], language: Language, rate: number, onStart?: StartCallback) {
    this.stop();
    const current = this.generation;
    if (parts.every((part) => part.clip)) {
      try {
        await this.playClips(parts.map((part) => part.clip!), language, rate, current, onStart);
        return;
      } catch {
        if (current !== this.generation) return;
      }
    }
    if (current === this.generation) {
      await speakText(parts.map((part) => part.text).join(" "), language, rate, { device: true, onStart });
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
      this.stopPlayback = () => { source.stop(); finish(); };
      source.start();
    });
  }

  private async playClips(ids: string[], language: Language, rate: number, current: number, onStart?: StartCallback) {
    const context = this.context ??= new AudioContext();
    const resume = context.resume();
    this.index ??= fetch(`${import.meta.env.BASE_URL}voice/clips.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Không tải được danh mục giọng.");
        return response.json() as Promise<ClipIndex>;
      })
      .catch((error) => { this.index = undefined; throw error; });
    let pending = this.buffers.get(language);
    if (!pending) {
      pending = fetch(`${import.meta.env.BASE_URL}voice/${language}.wav`)
        .then((response) => {
          if (!response.ok) throw new Error("Không tải được âm thanh.");
          return response.arrayBuffer();
        })
        .then((binary) => context.decodeAudioData(binary))
        .catch((error) => { this.buffers.delete(language); throw error; });
      this.buffers.set(language, pending);
    }
    const [index, buffer] = await Promise.all([this.index, pending, resume]);
    const voice = index[language];
    const clips = ids.map((id) => voice.clips[id]);
    if (clips.some((clip) => !clip)) throw new Error("Không tìm thấy clip.");
    for (const [index, [offset, samples]] of clips.entries()) {
      if (current !== this.generation) return;
      await new Promise<void>((resolve) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        source.connect(context.destination);
        const finish = () => {
          source.onended = null;
          source.disconnect();
          this.stopPlayback = undefined;
          resolve();
        };
        source.onended = finish;
        this.stopPlayback = () => { source.stop(); finish(); };
        source.start(0, offset / voice.sampleRate, samples / voice.sampleRate);
        if (index === 0) onStart?.();
      });
    }
  }
}

export async function startMicrophone(signal: AbortSignal, onTimeout: () => void) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Thiết bị chưa hỗ trợ micro.");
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
  const stop = () => {
    if (closed) return;
    closed = true;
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
      return frames < audioContext.sampleRate * 0.3 ? null : encodeMonoWav(chunks, audioContext.sampleRate);
    };
    return {
      stop,
      capture,
      async recognize(language: Language) {
        const audio = capture();
        if (!audio) return "";
        const reply = await api.transcribeDeviceSpeech(audio, language, signal);
        return reply.text;
      },
    };
  } catch (error) {
    stop();
    throw error;
  }
}

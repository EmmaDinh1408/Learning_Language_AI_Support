import type { Language } from "./api";
import { type AudioFeedbackSettings, defaultAudioFeedback, normalizeSpeechRate } from "./deviceApi";
import { type DeviceAudio, isMicrophoneActive } from "./deviceAudio";

/**
 * 8-Level EVE Audio Priority Hierarchy (EVE 4.2.2).
 *
 * 1. ESSENTIAL (100)        — Urgent / safety / boundary communication
 * 2. AAC_SENTENCE (85)      — Child's composed AAC sentence
 * 3. CONVERSATION (70)      — AI companion reply / Voice chat feedback
 * 4. LEARNING (60)          — Daily lessons, scenarios, schedule prompts
 * 5. SENTENCE_PATTERN (55)  — Sentence pattern models & examples
 * 6. VOCABULARY (50)        — Vocabulary review words & cards
 * 7. NAVIGATION (30)        — Main tabs & topic switches
 * 8. BUTTON (15)            — Secondary UI button labels
 */
export const AudioPriority = {
  BUTTON: 15,
  NAVIGATION: 30,
  VOCABULARY: 50,
  SENTENCE_PATTERN: 55,
  LEARNING: 60,
  CONVERSATION: 70,
  AAC_SENTENCE: 85,
  ESSENTIAL: 100,
} as const;

export type AudioPriorityLevel = (typeof AudioPriority)[keyof typeof AudioPriority];

export type AudioEngineState =
  | "UNINITIALIZED"
  | "INITIALIZING"
  | "READY"
  | "PLAYING"
  | "PAUSED"
  | "ERROR";

export type AudioFeedbackKind =
  | "essential"
  | "aac_sentence"
  | "card"
  | "vocabulary"
  | "sentence_pattern"
  | "lesson"
  | "conversation"
  | "schedule"
  | "topic"
  | "tab"
  | "button";

export type VoiceClipPart = { text: string; clip?: string };

/**
 * Privacy-safe audio latency & reliability telemetry record (T0-T7).
 * Strictly contains ZERO child text, ZERO transcripts, and ZERO PII.
 */
export type AudioDiagnosticEntry = {
  requestId: number;
  source: string;
  category: AudioFeedbackKind;
  priority: AudioPriorityLevel;
  locale: Language;
  engineState: AudioEngineState;
  queueState: "immediate" | "queued_init" | "superseded" | "dropped_mic" | "dropped_priority" | "dropped_setting";
  clipHit: boolean;
  cacheHit: boolean;
  cancellationReason: string;
  errorCode: string;
  t0TapMs: number;
  t1DispatchMs: number;
  t2EngineReadyMs?: number;
  t3SynthStartMs?: number;
  t4SynthDoneMs?: number;
  t5PlayStartMs?: number;
  t6FirstAudioMs?: number;
  t7EndMs?: number;
  latencyMs?: number;
};

type QueuedAudioRequest = {
  parts: VoiceClipPart[];
  kind: AudioFeedbackKind;
  priority: AudioPriorityLevel;
  language: Language;
  rate: number;
  source: string;
  profileScope: string;
  t0TapMs: number;
  onStart?: () => void;
};

const MAX_DIAGNOSTICS = 100;

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? Math.round(performance.now())
    : Date.now();
}

/**
 * Centralized EVE Audio Accessibility & Runtime Manager (EVE 4.2.2).
 *
 * Guarantees:
 * - Strictly offline: bundled clips + local Piper TTS via DeviceAudio (zero Cloud TTS).
 * - Explicit AudioEngineState lifecycle (UNINITIALIZED / INITIALIZING / READY / PLAYING / PAUSED / ERROR).
 * - Startup prewarm of bundled audio clips & native Piper engine status probe.
 * - Preserves the latest valid tap if received during INITIALIZING (never silently drops 1st tap!).
 * - Enforces 8-level priority hierarchy & acoustic mic safety.
 * - Privacy-safe T0-T7 latency telemetry ring buffer (zero child text logged).
 */
export class EveAudioAccessibilityManager {
  private engineState: AudioEngineState = "UNINITIALIZED";
  private currentPriority = 0;
  private isPlaying = false;
  private playbackToken = 0;
  private requestCounter = 0;
  private rate = 0.85;
  private language: Language = "vi";
  private profileScope = "default";
  private settings: AudioFeedbackSettings = { ...defaultAudioFeedback };
  private onError?: (message: string) => void;
  private pendingWhileInitializing: QueuedAudioRequest | null = null;
  private prewarmPromise: Promise<void> | null = null;
  private readonly diagnostics: AudioDiagnosticEntry[] = [];

  constructor(private readonly audio: DeviceAudio) {}

  configure(options: {
    language: Language;
    rate: number;
    profileScope?: string;
    settings?: Partial<AudioFeedbackSettings> | null;
    onError?: (message: string) => void;
  }) {
    this.language = options.language;
    this.rate = normalizeSpeechRate(options.rate);
    if (options.profileScope !== undefined) {
      this.profileScope = options.profileScope || "default";
    }
    this.settings = {
      ...defaultAudioFeedback,
      ...(options.settings ?? {}),
    };
    this.onError = options.onError;
  }

  getEngineState(): AudioEngineState {
    return this.engineState;
  }

  getSettings(): AudioFeedbackSettings {
    return this.settings;
  }

  getRecentDiagnostics(): readonly AudioDiagnosticEntry[] {
    return this.diagnostics;
  }

  private pushDiagnostic(entry: AudioDiagnosticEntry): void {
    this.diagnostics.push(entry);
    if (this.diagnostics.length > MAX_DIAGNOSTICS) {
      this.diagnostics.splice(0, this.diagnostics.length - MAX_DIAGNOSTICS);
    }
  }

  /**
   * Prewarms bundled audio clips and probes native speech status without blocking UI.
   * Any valid tap received while prewarming is kept and dispatched immediately upon READY.
   */
  prewarm(language: Language = this.language): Promise<void> {
    if (this.engineState === "READY" || this.engineState === "PLAYING") {
      void this.audio.prewarm(language);
      return Promise.resolve();
    }
    if (this.prewarmPromise) return this.prewarmPromise;
    this.engineState = "INITIALIZING";
    this.prewarmPromise = this.audio
      .prewarm(language)
      .then(() => {
        if (this.engineState === "INITIALIZING") {
          this.engineState = "READY";
        }
        this.flushPendingIfReady();
      })
      .catch(() => {
        // Bundled clips prewarm failure still allows local Piper TTS playback.
        if (this.engineState === "INITIALIZING") {
          this.engineState = "READY";
        }
        this.flushPendingIfReady();
      })
      .finally(() => {
        this.prewarmPromise = null;
      });
    return this.prewarmPromise;
  }

  private flushPendingIfReady(): void {
    const pending = this.pendingWhileInitializing;
    if (!pending) return;
    this.pendingWhileInitializing = null;
    if (pending.profileScope !== this.profileScope) return;
    if (isMicrophoneActive()) return;
    this.dispatchNow(pending, "queued_init");
  }

  stop(reason = "explicit_stop") {
    this.playbackToken += 1;
    this.pendingWhileInitializing = null;
    this.isPlaying = false;
    this.currentPriority = 0;
    if (this.engineState === "PLAYING") {
      this.engineState = "READY";
    }
    const last = this.diagnostics[this.diagnostics.length - 1];
    if (last && last.t7EndMs === undefined) {
      last.cancellationReason = reason;
      last.t7EndMs = nowMs();
    }
    this.audio.stop();
  }

  pause() {
    this.stop("paused");
    if (this.engineState === "READY" || this.engineState === "PLAYING") {
      this.engineState = "PAUSED";
    }
  }

  private isAllowedBySettings(kind: AudioFeedbackKind): boolean {
    switch (kind) {
      case "essential":
      case "aac_sentence":
      case "conversation":
      case "vocabulary":
      case "sentence_pattern":
        return true;
      case "card":
        return this.settings.readCards;
      case "topic":
        return this.settings.readTopics;
      case "tab":
        return this.settings.readTabs;
      case "button":
        return this.settings.readButtons;
      case "schedule":
        return this.settings.readSchedule;
      case "lesson":
        return this.settings.autoReadLessons;
      default:
        return true;
    }
  }

  private priorityFor(kind: AudioFeedbackKind): AudioPriorityLevel {
    switch (kind) {
      case "essential":
        return AudioPriority.ESSENTIAL;
      case "aac_sentence":
        return AudioPriority.AAC_SENTENCE;
      case "conversation":
        return AudioPriority.CONVERSATION;
      case "lesson":
      case "schedule":
        return AudioPriority.LEARNING;
      case "sentence_pattern":
        return AudioPriority.SENTENCE_PATTERN;
      case "vocabulary":
      case "card":
        return AudioPriority.VOCABULARY;
      case "tab":
      case "topic":
        return AudioPriority.NAVIGATION;
      case "button":
      default:
        return AudioPriority.BUTTON;
    }
  }

  speak(
    parts: VoiceClipPart[],
    options?: {
      kind?: AudioFeedbackKind;
      priority?: AudioPriorityLevel;
      language?: Language;
      rate?: number;
      force?: boolean;
      onlyWhenIdle?: boolean;
      source?: string;
      onStart?: () => void;
    },
  ): boolean {
    const t0 = nowMs();
    const cleanParts = parts.filter((part) => part.text && part.text.trim().length > 0);
    if (!cleanParts.length) return false;

    if (options?.onlyWhenIdle && (this.isPlaying || this.pendingWhileInitializing)) return false;

    const kind = options?.kind ?? "button";
    const priority = options?.priority ?? this.priorityFor(kind);
    const lang = options?.language ?? this.language;
    const source = options?.source ?? kind;

    // Never speak while the microphone is actively recording (prevents acoustic feedback loops)
    if (isMicrophoneActive()) {
      this.pushDiagnostic({
        requestId: ++this.requestCounter,
        source,
        category: kind,
        priority,
        locale: lang,
        engineState: this.engineState,
        queueState: "dropped_mic",
        clipHit: false,
        cacheHit: false,
        cancellationReason: "microphone_active",
        errorCode: "",
        t0TapMs: t0,
        t1DispatchMs: t0,
        t7EndMs: t0,
      });
      return false;
    }

    if (!options?.force && !this.isAllowedBySettings(kind)) {
      this.pushDiagnostic({
        requestId: ++this.requestCounter,
        source,
        category: kind,
        priority,
        locale: lang,
        engineState: this.engineState,
        queueState: "dropped_setting",
        clipHit: false,
        cacheHit: false,
        cancellationReason: "disabled_by_setting",
        errorCode: "",
        t0TapMs: t0,
        t1DispatchMs: t0,
        t7EndMs: t0,
      });
      return false;
    }

    // Never allow low-priority UI/navigation prompts to interrupt high-priority Essential/AAC speech
    if (this.isPlaying && this.currentPriority >= AudioPriority.AAC_SENTENCE && priority < this.currentPriority) {
      this.pushDiagnostic({
        requestId: ++this.requestCounter,
        source,
        category: kind,
        priority,
        locale: lang,
        engineState: this.engineState,
        queueState: "dropped_priority",
        clipHit: false,
        cacheHit: false,
        cancellationReason: "higher_priority_active",
        errorCode: "",
        t0TapMs: t0,
        t1DispatchMs: t0,
        t7EndMs: t0,
      });
      return false;
    }

    const req: QueuedAudioRequest = {
      parts: cleanParts,
      kind,
      priority,
      language: lang,
      rate: normalizeSpeechRate(options?.rate ?? this.rate),
      source,
      profileScope: this.profileScope,
      t0TapMs: t0,
      onStart: options?.onStart,
    };

    // If engine is still in brief startup prewarm AND this is a bundled-clip request,
    // wait for prewarm without dropping the first tap; if dynamic TTS, dispatch immediately
    // while prewarm continues in parallel!
    if (this.engineState === "INITIALIZING" && cleanParts.every((p) => Boolean(p.clip))) {
      if (!this.pendingWhileInitializing || priority >= this.pendingWhileInitializing.priority) {
        this.pendingWhileInitializing = req;
      }
      return true;
    }

    if (this.engineState === "UNINITIALIZED" || this.engineState === "PAUSED" || this.engineState === "ERROR") {
      this.engineState = "READY";
    }

    this.dispatchNow(req, "immediate");
    return true;
  }

  private dispatchNow(req: QueuedAudioRequest, queueState: "immediate" | "queued_init"): void {
    const requestId = ++this.requestCounter;
    const token = ++this.playbackToken;
    const t1 = nowMs();

    // Mark previous unfinished diagnostic as cleanly superseded (never silent drop)
    const prev = this.diagnostics[this.diagnostics.length - 1];
    if (prev && prev.t7EndMs === undefined) {
      prev.cancellationReason = `superseded_by_${req.kind}`;
      prev.t7EndMs = t1;
    }

    const entry: AudioDiagnosticEntry = {
      requestId,
      source: req.source,
      category: req.kind,
      priority: req.priority,
      locale: req.language,
      engineState: this.engineState,
      queueState,
      clipHit: false,
      cacheHit: false,
      cancellationReason: "",
      errorCode: "",
      t0TapMs: req.t0TapMs,
      t1DispatchMs: t1,
    };
    this.pushDiagnostic(entry);

    this.isPlaying = true;
    this.currentPriority = req.priority;
    this.engineState = "PLAYING";

    void this.audio
      .play(req.parts, req.language, req.rate, req.onStart, {
        onEngineReady: (clipHit) => {
          entry.t2EngineReadyMs = nowMs();
          entry.clipHit = clipHit;
        },
        onSynthStart: (cacheHit) => {
          entry.t3SynthStartMs = nowMs();
          entry.cacheHit = cacheHit;
        },
        onSynthDone: (cacheHit) => {
          entry.t4SynthDoneMs = nowMs();
          entry.cacheHit = cacheHit;
        },
        onPlayStart: () => {
          entry.t5PlayStartMs = nowMs();
        },
        onFirstAudio: () => {
          const t6 = nowMs();
          entry.t6FirstAudioMs = t6;
          entry.latencyMs = Math.max(0, t6 - entry.t0TapMs);
        },
      })
      .catch((err: unknown) => {
        entry.errorCode = err instanceof Error ? err.name || "playback_error" : "playback_error";
        if (token === this.playbackToken) {
          this.engineState = "ERROR";
          if (req.priority >= AudioPriority.VOCABULARY) {
            this.onError?.(
              req.language === "vi"
                ? "Chưa phát được giọng đọc. Câu vẫn hiển thị trên màn hình."
                : "Audio is unavailable. The words are still on screen.",
            );
          }
        }
      })
      .finally(() => {
        entry.t7EndMs = nowMs();
        if (token === this.playbackToken) {
          this.isPlaying = false;
          this.currentPriority = 0;
          if (this.engineState === "PLAYING") {
            this.engineState = "READY";
          }
        }
      });
  }

  speakText(
    text: string,
    kind: AudioFeedbackKind = "button",
    options?: {
      language?: Language;
      force?: boolean;
      clip?: string;
      source?: string;
      onStart?: () => void;
    },
  ): boolean {
    return this.speak([{ text, clip: options?.clip }], {
      kind,
      language: options?.language,
      force: options?.force,
      source: options?.source ?? kind,
      onStart: options?.onStart,
    });
  }
}

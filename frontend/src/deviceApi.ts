import { profileRequest } from "./profileContext";
import type { CardKind, Language } from "./api";

export type SpeechRate = 0.5 | 0.75 | 1 | 1.25 | 1.5;
export const SPEECH_RATES: readonly SpeechRate[] = [0.5, 0.75, 1, 1.25, 1.5] as const;
export type AutoLockMinutes = 1 | 5 | 10 | 15;
export const AUTO_LOCK_OPTIONS: readonly AutoLockMinutes[] = [1, 5, 10, 15] as const;

export function normalizeSpeechRate(rate: number | undefined | null): SpeechRate {
  if (rate === 0.5 || rate === 0.75 || rate === 1 || rate === 1.25 || rate === 1.5) return rate;
  if (rate !== undefined && rate !== null && Math.abs(rate - 0.8) < 0.05) return 0.75;
  return 1;
}

export type Settings = {
  columns: 2 | 3;
  rate: SpeechRate | 0.8;
  autoRead: boolean;
  translations: boolean;
};
export const defaults: Settings = { columns: 3, rate: 1, autoRead: true, translations: false };

export type AacMode = "free" | "smart" | "guided";
export type GuidedSupportLevel = "gentle" | "standard" | "detailed";
export type SentenceDisplay = "expanded" | "compact";

export type AudioFeedbackSettings = {
  readButtons: boolean;
  readTabs: boolean;
  readTopics: boolean;
  readCards: boolean;
  readSchedule: boolean;
  autoReadLessons: boolean;
};

export const defaultAudioFeedback: AudioFeedbackSettings = {
  readButtons: true,
  readTabs: true,
  readTopics: true,
  readCards: true,
  readSchedule: true,
  autoReadLessons: true,
};

export type AacSettings = {
  aacMode: AacMode;
  smartSuggestions: boolean;
  suggestedPhrases: boolean;
  guidedSupportLevel: GuidedSupportLevel;
  sentenceDisplay: SentenceDisplay;
  personalizeFromHistory: boolean;
  favoriteCardIds: string[];
  pinnedCoreIds: string[];
  priorityTopics: string[];
  audioFeedback?: AudioFeedbackSettings;
};

export const defaultAacSettings: AacSettings = {
  aacMode: "smart",
  smartSuggestions: true,
  suggestedPhrases: true,
  guidedSupportLevel: "gentle",
  sentenceDisplay: "expanded",
  personalizeFromHistory: true,
  favoriteCardIds: [],
  pinnedCoreIds: ["I", "want", "help", "core_not", "more", "stop"],
  priorityTopics: [],
  audioFeedback: defaultAudioFeedback,
};

export type AacPhraseSuggestion = {
  id: string;
  text: string;
  cardIds: string[];
  kind: "completion" | "expansion" | "reformulation" | "clarification" | "safe_alternative" | "safe_support" | "phrase";
  previewOnly?: boolean;
};

export type AacAnalyzeResponse = {
  cardIds: string[];
  mode: AacMode;
  revision: number;
  degraded: boolean;
  suggestions: { cardId: string; kind: string }[];
  phrases: AacPhraseSuggestion[];
  completions: AacPhraseSuggestion[];
  expansions: AacPhraseSuggestion[];
  reformulations: AacPhraseSuggestion[];
  clarifications: AacPhraseSuggestion[];
  analysis: {
    intent: string;
    hasNegation?: boolean;
    isImaginative?: boolean;
    clauseCount: number;
    paragraphCount?: number;
    totalCards: number;
    activeWindowSize?: number;
  };
};

export type Card = {
  id: string;
  vi: string;
  en: string;
  category: string;
  kind: CardKind;
  icon: string;
  photo?: string | null;
  hidden?: boolean;
  pos?: string;
  vocabTier?: "core" | "fringe" | "essential";
  coreGroup?: string;
  isPunctuation?: boolean;
};

export type TopicItem = {
  id: string;
  vi: string;
  en: string;
  icon: string;
  color: string;
  description: string;
  photo?: string | null;
  sortOrder: number;
  hidden: boolean;
  builtIn: boolean;
  status: "active" | "archived";
  createdAt?: string;
  updatedAt?: string;
};

type ScheduleStep = { vi: string; en: string; cardId: string | null };
export type Activity = ScheduleStep & { id: string; hidden?: boolean; done?: boolean; steps?: ScheduleStep[] };
export type LocalizedText = { vi: string; en: string };

export type Scenario = LocalizedText & {
  id: string;
  question: LocalizedText;
  followup: LocalizedText;
  options: { id: string; branches: (LocalizedText & { id: string })[] }[];
  end: string[];
  published?: boolean;
};

export type ScenarioOptionV41 = {
  id: string;
  cardId?: string | null;
  vi: string;
  en: string;
  replyVi: string;
  replyEn: string;
  nextNodeId: string;
};

export type ScenarioNodeV41 = {
  id: string;
  kind: "prompt" | "ending";
  speaker?: string;
  vi: string;
  en: string;
  cardId?: string | null;
  segment?: string;
  options: ScenarioOptionV41[];
};

export type ScenarioV41 = {
  id: string;
  version: 2;
  vi: string;
  en: string;
  topicId: string;
  difficulty: number;
  entryNodeId: string;
  published: boolean;
  builtIn?: boolean;
  nodes: ScenarioNodeV41[];
};

export type ScenarioValidationReport = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  nodeCount: number;
  endingCount: number;
};

export type PlanActivityType = "aac" | "lesson" | "scenario" | "practice" | "routine" | "freeplay";
export type PlanActivity = {
  id: string;
  planDate: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  titleVi: string;
  titleEn: string;
  activityType: PlanActivityType;
  cardId?: string | null;
  topicId?: string | null;
  lessonId?: string | null;
  scenarioId?: string | null;
  notes: string;
  steps: ScheduleStep[];
  sortOrder: number;
  status: "draft" | "published";
  done: boolean;
  repeatWeekly: boolean;
  updatedAt?: string;
};

export type PlanOverlap = {
  firstId: string;
  secondId: string;
  messageVi: string;
  messageEn: string;
};

export type DayPlan = {
  date: string;
  weekday: number;
  items: PlanActivity[];
  overlaps: PlanOverlap[];
};

export type PlanVersion = {
  id: string;
  planScope: string;
  summary: string;
  status: string;
  createdAt: string;
};

export type WeekPlanV41 = {
  weekStart: string;
  weekEnd: string;
  selectedDate: string;
  days: DayPlan[];
  templates: { id: string; vi: string; en: string; count: number }[];
  versions: PlanVersion[];
};

export type TopicMasterySummary = {
  nodeId: string;
  topicId: string;
  vi: string;
  en: string;
  color: string;
  cardCount: number;
  completedCards: number;
  dueCards: number;
  exposures: number;
  state: "insufficient_data" | "not_started" | "introducing" | "practicing" | "completed" | "needs_review" | "parent_confirmed";
  stateLabelVi: string;
  stateLabelEn: string;
  masteryScore: number;
  overrideSource?: "parent" | "algorithm";
  parentNote?: string;
};

export type PathRecommendation = {
  id: string;
  priority: number;
  kind: "review" | "lesson" | "scenario";
  topicId: string;
  cardIds: string[];
  titleVi: string;
  titleEn: string;
  reasonVi: string;
  reasonEn: string;
  estimatedMin: number;
};

export type LearningPathDiffItem = {
  id?: string;
  topicId?: string;
  labelVi: string;
  labelEn: string;
  reasonVi?: string;
  reasonEn?: string;
};

export type LearningPathRecalculation = {
  status: "changed" | "unchanged" | "insufficient_data";
  summaryVi: string;
  summaryEn: string;
  reasonVi: string;
  reasonEn: string;
  added: LearningPathDiffItem[];
  movedToReview: LearningPathDiffItem[];
  deprioritized: LearningPathDiffItem[];
  kept: LearningPathDiffItem[];
  updatedAt: string;
};

export type LearningPathV41 = {
  locale: Language;
  day: string;
  historyEnabled: boolean;
  evidenceSummary: {
    totalExposures: number;
    reviewDueCount: number;
    topicsCompleted: number;
    totalTopics: number;
    graphNodes: number;
    graphEdges: number;
  };
  topics: TopicMasterySummary[];
  recommendations: PathRecommendation[];
  recalculation?: LearningPathRecalculation;
};

export type LessonActivityKind =
  | "image_recognition"
  | "listen_and_pick"
  | "word_image_match"
  | "listen_new_word"
  | "aac_card_review"
  | "sentence_building"
  | "speaking_practice"
  | "simple_comprehension"
  | "communication_scenario"
  | "sequence_ordering";

export type LessonStep = {
  id: string;
  kind: LessonActivityKind;
  promptVi: string;
  promptEn: string;
  targetCardId?: string | null;
  optionCardIds?: string[];
  expectedSequence?: string[];
  optional?: boolean;
  acceptAnyOption?: boolean;
};

export type LessonSessionState = {
  sessionId: string;
  lessonId: string;
  currentStep: number;
  totalSteps: number;
  completedSteps: number[];
  status: "in_progress" | "paused" | "completed";
  stars: number;
  updatedAt: string;
};

export type DailyLesson = {
  id: string;
  topicId: string;
  titleVi: string;
  titleEn: string;
  summaryVi: string;
  summaryEn: string;
  difficulty: number;
  estimatedMin: number;
  source: string;
  steps: LessonStep[];
  session?: LessonSessionState | null;
};

export type DailyLessonsResponse = {
  day: string;
  locale: Language;
  completedToday: number;
  starsToday: number;
  lessons: DailyLesson[];
  activityLabels: { vi: Record<string, string>; en: Record<string, string> };
};

export type ContentStudioDraftCard = {
  tempId?: string;
  vi: string;
  en: string;
  kind: CardKind;
  icon: string;
  pos?: string;
  semanticType?: string;
  semanticRoles?: string[];
  meaningVi?: string;
  meaningEn?: string;
  contexts?: string[];
  selected?: boolean;
};

export type ContentStudioDraftSentencePattern = {
  id?: string;
  patternVi: string;
  patternEn?: string;
  tokensVi?: string[];
  tokensEn?: string[];
  intent?: string;
  difficulty?: number;
  selected?: boolean;
};

export type ContentStudioDraft = {
  topic?: { vi: string; en: string; icon: string; color: string; description: string };
  cards?: ContentStudioDraftCard[];
  relations?: { source: string; target: string; sourceLabel?: string; targetLabel?: string; relationType: string; weight?: number }[];
  phrases?: { vi: string; en?: string }[];
  sampleSentences?: { vi: string; en?: string }[];
  sentencePatterns?: ContentStudioDraftSentencePattern[];
  lesson?: { titleVi: string; titleEn: string; summaryVi: string; summaryEn: string; steps: LessonStep[] };
  scenario?: ScenarioV41;
};

export type ContentStudioJob = {
  id: string;
  idempotencyKey?: string | null;
  jobType: "topic_pack" | "scenario_pack" | "lesson_pack" | "weekly_pack" | "sentence_pattern_pack";
  input: {
    jobType: string;
    topicPrompt: string;
    ageGroup: "3-5" | "6-8" | "9-10";
    cardCount: number;
    scenarioTurns: number;
    bilingual: boolean;

  };
  status: "queued" | "d1_outline" | "d2_generating" | "d3_validated" | "ready_for_review" | "published" | "failed" | "canceled";
  step: string;
  progress: number;
  provider: string;
  model: string;
  outline: Record<string, unknown>;
  draft: ContentStudioDraft;
  validation: {
    valid?: boolean;
    issues?: string[];
    errors?: string[];
    warnings?: string[];
    parentSummary?: string[];
    suggestedTopics?: { id: string; vi: string; en: string }[];
    partialCount?: { requested: number; generated: number };
    diff?: Record<string, unknown>;
  };
  published: {
    topicId?: string | null;
    cardIds?: string[];
    lessonId?: string | null;
    scenarioId?: string | null;
    linguisticEdges?: number;
    linguisticPatterns?: number;
    sentencePatternIds?: string[];
  };
  errorMessage: string;
  createdAt: string;
  updatedAt: string;
};

export type AiHealthState =
  | "CLOUD_READY"
  | "CLOUD_NOT_CONFIGURED"
  | "AUTH_REQUIRED"
  | "AUTH_EXPIRED"
  | "EDGE_NOT_DEPLOYED"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_AUTH_ERROR"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_TIMEOUT"
  | "EDGE_UNAVAILABLE";

export type AuthSummary = {
  parentPinUnlocked: boolean;
  cloudConfigured: boolean;
  cloudSignedIn: boolean;
  cloudOwnerId: string | null;
  canInlineSignIn: boolean;
};

export type EdgeServiceProbe = {
  state: string;
  httpStatus: number;
  provider: string;
  primaryModel: string;
  modelsConfigured: number;
};

export type AiHealthResponse = {
  state: AiHealthState;
  messageVi: string;
  messageEn: string;
  auth: AuthSummary;
  services: {
    contentStudio?: EdgeServiceProbe;
    voiceCompanion?: EdgeServiceProbe;
  };
  checkedAt: string;
  cached?: boolean;
};

export type LearningActivityType = "vocabulary" | "sentence_patterns" | "daily_lesson";
export type LearningSessionStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED" | "INTERRUPTED";

export type OperationalLearningSession = {
  sessionId: string;
  activityType: LearningActivityType;
  day: string;
  locale: Language;
  contentVersion: string;
  status: LearningSessionStatus;
  currentStep: number;
  completedItems: string[];
  state: Record<string, unknown>;
  startedAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
  persisted: boolean;
};

export type SentencePatternItem = {
  id: string;
  topicId: string;
  patternVi: string;
  patternEn: string;
  tokensVi: string[];
  tokensEn: string[];
  acceptedVariantsVi?: string[];
  acceptedVariantsEn?: string[];
  distractorsVi?: string[];
  distractorsEn?: string[];
  intent: string;
  difficulty: number;
  source: "builtin" | "studio" | "custom";
};

export type ActivityKind = "aac" | "practice" | "scenario";
export type Outcome = "matched" | "other" | "unavailable";
export type DayCounts = Record<ActivityKind, number>;
export type CardCounts = { aac: number; practice: number; review: number };
export type LearningPlan = {
  day: string;
  personalized: boolean;
  completed: number;
  items: { cardId: string; reason: "due" | "familiar" | "new"; dueDay: string | null }[];
};

export type DeviceState = {
  pendingSync?: boolean;
  profileId?: string;
  name: string | null;
  autoLockMinutes?: AutoLockMinutes;
  settings: Settings;
  aacSettings?: AacSettings;
  topics?: TopicItem[];
  cards: Card[];
  schedule: Activity[];
  todayPlan?: DayPlan;
  scenarios: Scenario[];
  scenariosV41?: ScenarioV41[];
  branchEnabled: boolean;
  connected: boolean;
  weeklyToday?: Partial<Record<Language, WeekDay>>;
};

export type Goal = "needs" | "feelings" | "review" | "routines" | "help" | "choice" | "rest";
export type WeekDay = { goal: Goal; cards: { id: string; reason: string }[] };
export type WeekPlan = { week: string; revision: number; suggestion: WeekDay[]; draft: WeekDay[] | null; approved: WeekDay[] | null };

export type PeriodSummary = {
  aac: number;
  practice: number;
  scenario: number;
  reviews?: number;
  lessonsCompleted: number;
  stars: number;
  activeDays?: number;
  startDate?: string;
  endDate?: string;
};

export type ParentState = DeviceState & {
  syncConflict?: boolean;
  lastSynced?: string | null;
  history: boolean;
  ai: boolean;
  workspaceSync: boolean;
  canConnect: boolean;
  days: Record<string, DayCounts>;
  days30?: Record<string, DayCounts>;
  lessonsByDay30?: Record<string, { completed: number; stars: number }>;
  cardUsage: Record<string, Record<string, CardCounts>>;
  cardUsage30?: Record<string, Record<string, CardCounts>>;
  activeDays: { current: number; previous: number };
  activeDays30?: { current: number; previous: number };
  previousSummary?: { aac: number; distinct: number; reviews: number };
  previousSummary30?: { aac: number; distinct: number; reviews: number };
  summaryToday?: PeriodSummary;
  summary7?: PeriodSummary;
  summary30?: PeriodSummary;
};

export type SavedTurn = {
  id: string; session_id: string; created_at: string; locale: "vi" | "en";
  child: string; eve: string; provider: string; has_audio: boolean;
};
export type VoicebotConfig = {
  ageGroup: "3-5" | "6-8" | "9-12" | "13-17";
  aiMode: "auto" | "online" | "offline";
  replyLength: "short" | "medium";
  topics: string[];
  dailyLimitMinutes: 15 | 30 | 45 | 60;
};
export type ChatHistory = {
  turns: SavedTurn[]; before: string | null; memories: { id: string; fact: string }[];
  saveHistory: boolean; cloudSync: boolean; onlineAi: boolean; canSync: boolean; canOnline: boolean; pendingSync: boolean;
  voicebotConfig: VoicebotConfig; cloudStatus?: string; mandatoryProtections: string[];
};

export function dayKey(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export class DeviceError extends Error {
  constructor(message: string, readonly status: number, readonly attemptsLeft?: number, readonly retryAfter?: number) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v2/${path}`, profileRequest({ ...init, cache: "no-store" }));
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new DeviceError(data?.error ?? "Không kết nối được dữ liệu EVE trên máy.", response.status, data?.attemptsLeft, data?.retryAfter);
  }
  return data as T;
}

/** Local writes that must reach the Cloud quickly (EVE 5.2.0: sync is event-driven, not only periodic). */
const SYNC_TRIGGER = /^(event|mark|plan\/mark|learning\/(review|session)|lessons\/progress|setup|parent\/(?!lock|touch|connect|disconnect|unlock|erase|ai-health))/;
export const SYNC_SOON_EVENT = "eve:sync-soon";

export function post<T = { ok: boolean }>(path: string, body: object = {}, options: {
  token?: string; signal?: AbortSignal; keepalive?: boolean;
} = {}): Promise<T> {
  const result = request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(options.token ? { "X-Eve-Parent": options.token } : {}) },
    body: JSON.stringify(body),
    signal: options.signal,
    keepalive: options.keepalive,
  });
  if (SYNC_TRIGGER.test(path) && typeof window !== "undefined") {
    void result.then(() => window.dispatchEvent(new Event(SYNC_SOON_EVENT)), () => undefined);
  }
  return result;
}

export const device = {
  profiles: (token: string) => request<{ current: string; profiles: { id: string; name: string; cloud: boolean }[] }>("profiles", {
    headers: { "X-Eve-Parent": token },
  }),
  state: (day: string, signal?: AbortSignal) => request<DeviceState>(`state?day=${day}`, { signal }),
  gate: (signal: AbortSignal) => request<{ retryAfter: number }>("gate", { signal }),
  parent: (day: string, token: string) => request<ParentState>(`parent/state?day=${day}`, { headers: { "X-Eve-Parent": token } }),
  week: (day: string, locale: Language, token: string, signal?: AbortSignal) =>
    request<WeekPlan>(`parent/week?day=${day}&locale=${locale}`, { signal, headers: { "X-Eve-Parent": token } }),
  planV41: (day: string, token: string, signal?: AbortSignal) =>
    request<WeekPlanV41>(`parent/plan?day=${day}`, { signal, headers: { "X-Eve-Parent": token } }),
  markPlanItem: (id: string, done: boolean) => post<{ ok: boolean; id: string; done: boolean }>("plan/mark", { id, done }),
  learningPath: (day: string, locale: Language, token: string, signal?: AbortSignal) =>
    request<LearningPathV41>(`parent/learning-path?day=${day}&locale=${locale}`, { signal, headers: { "X-Eve-Parent": token } }),
  lessons: (day: string, locale: Language, signal?: AbortSignal) =>
    request<DailyLessonsResponse>(`lessons?day=${day}&locale=${locale}`, { signal }),
  lessonProgress: (body: {
    lessonId: string;
    sessionId?: string;
    day: string;
    stepIndex: number;
    totalSteps: number;
    action: "start" | "complete_step" | "skip_step" | "pause" | "complete_lesson";
    answer?: unknown;
  }) => post<LessonSessionState>("lessons/progress", body),
  contentStudioJobs: (token: string, signal?: AbortSignal) =>
    request<{ jobs: ContentStudioJob[]; cloudConfigured?: boolean; auth?: AuthSummary }>("parent/content-studio", {
      signal,
      headers: { "X-Eve-Parent": token },
    }),
  aiHealth: (token: string, refresh = false, signal?: AbortSignal) =>
    request<AiHealthResponse>(`parent/ai-health${refresh ? "?refresh=1" : ""}`, {
      signal,
      headers: { "X-Eve-Parent": token },
    }),
  availability: (signal: AbortSignal) => request<Record<"vi" | "en", boolean>>("speech/availability", { signal }),
  speechStatus: (signal?: AbortSignal) => request<{
    runtime: string;
    ttsState: string;
    loadedVoiceLanguage?: string;
    cacheSize?: number;
    lastWarmupMs?: number;
    languages: Record<"vi" | "en", boolean>;
  }>("speech/status", { signal }),
  event: (kind: ActivityKind, id: string, outcome?: Outcome, cardIds?: string[], onError?: () => void) =>
    post("event", { kind, id, outcome, cardIds, day: dayKey() }).catch(() => onError?.()),
  suggestions: (day: string, locale: Language, prefix: string[], signal: AbortSignal) =>
    post<{ cardIds: string[] }>("aac/suggestions", { day, locale, prefix }, { signal }),
  analyzeAac: (
    body: {
      day: string;
      locale: Language;
      prefix: string[];
      mode: AacMode;
      revision: number;
      topicId?: string;
    },
    signal: AbortSignal,
  ) => post<AacAnalyzeResponse>("aac/analyze", body, { signal }),
  learning: (day: string, locale: Language, signal?: AbortSignal) =>
    request<LearningPlan>(`learning?day=${day}&locale=${locale}`, { signal }),
  review: (day: string, locale: Language, cardId: string, rating: "again" | "remembered") =>
    post<LearningPlan & { recorded: boolean }>("learning/review", { day, locale, cardId, rating }),
  learningSession: (day: string, locale: Language, activityType: LearningActivityType, signal?: AbortSignal) =>
    request<OperationalLearningSession>(
      `learning/session?day=${encodeURIComponent(day)}&locale=${locale}&activityType=${encodeURIComponent(activityType)}`,
      { signal },
    ),
  saveLearningSession: (body: {
    day: string;
    locale: Language;
    activityType: LearningActivityType;
    status?: LearningSessionStatus;
    currentStep?: number;
    completedItemId?: string;
    completedItems?: string[];
    state?: Record<string, unknown>;
    contentVersion?: string;
  }) => post<OperationalLearningSession>("learning/session", body),
  sentencePatterns: (day: string, locale: Language, signal?: AbortSignal) =>
    request<{
      day: string;
      locale: Language;
      items: SentencePatternItem[];
      session: OperationalLearningSession;
    }>(`learning/sentence-patterns?day=${encodeURIComponent(day)}&locale=${locale}`, { signal }),
  chatHistory: (token: string, before?: string) =>
    request<ChatHistory>(`chat/parent${before ? "?before=" + encodeURIComponent(before) : ""}`, { headers: { "X-Eve-Parent": token } }),
  chatAudio: async (token: string, id: string) => {
    const response = await fetch(`/api/v2/chat/parent/audio/${encodeURIComponent(id)}`, profileRequest({
      headers: { "X-Eve-Parent": token }, cache: "no-store",
    }));
    if (!response.ok) throw new DeviceError("Chưa mở được bản ghi.", response.status);
    return response.blob();
  },
};

export function readSystemStatus(token: string, signal: AbortSignal) {
  return request<{ runtime: "embedded" | "server"; sqlite: "ok"; supabaseConfigured: boolean }>("parent/system",
    { headers: { "X-Eve-Parent": token }, signal });
}

export function normalizedSpeech(text: string, locale: string): string {
  return text.normalize("NFC").toLocaleLowerCase(locale)
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "").replace(/\s+/gu, " ");
}

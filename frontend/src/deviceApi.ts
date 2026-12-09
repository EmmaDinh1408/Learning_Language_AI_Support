import { profileRequest } from "./profileContext";
import type { CardKind, Language } from "./api";

export type Settings = { columns: 2 | 3; rate: 0.8 | 1; autoRead: boolean; translations: boolean };
export const defaults: Settings = { columns: 3, rate: 1, autoRead: true, translations: false };
export type Card = { id: string; vi: string; en: string; category: string; kind: CardKind; icon: string; photo?: string | null; hidden?: boolean };
export type ScheduleStep = { vi: string; en: string; cardId: string | null };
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
  profileId?: string;
  name: string | null; settings: Settings; cards: Card[]; schedule: Activity[]; scenarios: Scenario[];
  branchEnabled: boolean; connected: boolean;
  weeklyToday?: Partial<Record<Language, WeekDay>>;
};
export type Goal = "needs" | "feelings" | "review" | "routines" | "help" | "choice" | "rest";
export type WeekDay = { goal: Goal; cards: { id: string; reason: string }[] };
export type WeekPlan = { week: string; revision: number; suggestion: WeekDay[]; draft: WeekDay[] | null; approved: WeekDay[] | null };
export type ParentState = DeviceState & {
  history: boolean;
  ai: boolean;
  workspaceSync: boolean;
  canConnect: boolean;
  days: Record<string, DayCounts>;
  cardUsage: Record<string, Record<string, CardCounts>>;
  activeDays: { current: number; previous: number };
  previousSummary?: { aac: number; distinct: number; reviews: number };
};

export type SavedTurn = {
  id: string; session_id: string; created_at: string; locale: "vi" | "en";
  child: string; eve: string; provider: string; has_audio: boolean;
};
export type ChatHistory = {
  turns: SavedTurn[]; before: string | null; memories: { id: string; fact: string }[];
  saveHistory: boolean; cloudSync: boolean; onlineAi: boolean; canSync: boolean; canOnline: boolean; pendingSync: boolean;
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

export function post<T = { ok: boolean }>(path: string, body: object = {}, options: {
  token?: string; signal?: AbortSignal; keepalive?: boolean;
} = {}): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(options.token ? { "X-Eve-Parent": options.token } : {}) },
    body: JSON.stringify(body),
    signal: options.signal,
    keepalive: options.keepalive,
  });
}

export const device = {
  profiles: (token: string) => request<{ current: string; profiles: { id: string; name: string; cloud: boolean }[] }>("profiles", {
    headers: { "X-Eve-Parent": token },
  }),
  approvedProposals: (token: string, signal: AbortSignal) => request<{
    items: { id: string; kind: "week" | "scenario"; title: string; detail: string }[];
  }>("parent/proposals", { headers: { "X-Eve-Parent": token }, signal }),
  state: (day: string, signal?: AbortSignal) => request<DeviceState>(`state?day=${day}`, { signal }),
  gate: (signal: AbortSignal) => request<{ retryAfter: number }>("gate", { signal }),
  parent: (day: string, token: string) => request<ParentState>(`parent/state?day=${day}`, { headers: { "X-Eve-Parent": token } }),
  week: (day: string, locale: Language, token: string, signal?: AbortSignal) =>
    request<WeekPlan>(`parent/week?day=${day}&locale=${locale}`, { signal, headers: { "X-Eve-Parent": token } }),
  availability: (signal: AbortSignal) => request<Record<"vi" | "en", boolean>>("speech/availability", { signal }),
  event: (kind: ActivityKind, id: string, outcome?: Outcome, cardIds?: string[]) =>
    post("event", { kind, id, outcome, cardIds, day: dayKey() }).catch(() => undefined),
  suggestions: (day: string, locale: Language, prefix: string[], signal: AbortSignal) =>
    post<{ cardIds: string[] }>("aac/suggestions", { day, locale, prefix }, { signal }),
  learning: (day: string, locale: Language, signal?: AbortSignal) =>
    request<LearningPlan>(`learning?day=${day}&locale=${locale}`, { signal }),
  review: (day: string, locale: Language, cardId: string, rating: "again" | "remembered") =>
    post<LearningPlan & { recorded: boolean }>("learning/review", { day, locale, cardId, rating }),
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

export function normalizedSpeech(text: string, locale: string): string {
  return text.normalize("NFC").toLocaleLowerCase(locale)
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "").replace(/\s+/gu, " ");
}

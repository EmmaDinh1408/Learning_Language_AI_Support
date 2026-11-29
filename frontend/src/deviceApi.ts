import type { CardKind } from "./api";

export type Settings = { columns: 2 | 3; rate: 0.8 | 1; autoRead: boolean; translations: boolean };
export const defaults: Settings = { columns: 3, rate: 1, autoRead: true, translations: false };
export type Card = { id: string; vi: string; en: string; category: string; kind: CardKind; icon: string; photo?: string | null; hidden?: boolean };
export type Activity = { id: string; vi: string; en: string; cardId: string | null; hidden?: boolean; done?: boolean };
export type ActivityKind = "aac" | "practice" | "scenario";
export type Outcome = "matched" | "other" | "unavailable";
export type DayCounts = Record<ActivityKind, number>;
export type DeviceState = { name: string | null; settings: Settings; cards: Card[]; schedule: Activity[]; branchEnabled: boolean };
export type ParentState = DeviceState & {
  history: boolean;
  ai: boolean;
  connected: boolean;
  canConnect: boolean;
  days: Record<string, DayCounts>;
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
  const response = await fetch(`/api/v2/${path}`, { ...init, cache: "no-store" });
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
  state: (day: string, signal?: AbortSignal) => request<DeviceState>(`state?day=${day}`, { signal }),
  gate: (signal: AbortSignal) => request<{ retryAfter: number }>("gate", { signal }),
  parent: (day: string, token: string) => request<ParentState>(`parent/state?day=${day}`, { headers: { "X-Eve-Parent": token } }),
  availability: (signal: AbortSignal) => request<Record<"vi" | "en", boolean>>("speech/availability", { signal }),
  event: (kind: ActivityKind, id: string, outcome?: Outcome) =>
    post("event", { kind, id, outcome, day: dayKey() }).catch(() => undefined),
  chatHistory: (token: string, before?: string) =>
    request<ChatHistory>(`chat/parent${before ? "?before=" + encodeURIComponent(before) : ""}`, { headers: { "X-Eve-Parent": token } }),
  chatAudio: async (token: string, id: string) => {
    const response = await fetch(`/api/v2/chat/parent/audio/${encodeURIComponent(id)}`, {
      headers: { "X-Eve-Parent": token }, cache: "no-store",
    });
    if (!response.ok) throw new DeviceError("Chưa mở được bản ghi.", response.status);
    return response.blob();
  },
};

export function normalizedSpeech(text: string, locale: string): string {
  return text.normalize("NFC").toLocaleLowerCase(locale)
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "").replace(/\s+/gu, " ");
}

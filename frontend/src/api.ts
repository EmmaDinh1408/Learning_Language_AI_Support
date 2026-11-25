export type Language = "vi" | "en";
export type CardKind = "pronoun" | "verb" | "noun" | "feeling";

export type Account = {
  id: string;
  name: string;
  email: string;
  childName: string;
  language: Language;
};

export type ApiCard = {
  id: string;
  translations: Record<string, string>;
  kind: CardKind;
  category: string;
  icon: string;
};

export type CreateCardInput = {
  translations: Record<Language, string>;
  kind: CardKind;
  category: string;
  icon: string;
};

export type ScheduleItem = {
  id: string;
  time: string;
  vi: string;
  en: string;
  icon: string;
  color: string;
  done: boolean;
};

export type Progress = {
  aacUses: number;
  conversations: number;
  cardCount: number;
  period: string;
};

export type Preferences = {
  grid: "2 × 2" | "3 × 3";
  showTranslations: boolean;
  rate: "0.75×" | "0.85×" | "1.0×";
  sound: boolean;
};

export type PartnerReply = {
  text: string;
  intent: string;
  suggestions: string[];
  provider: "qwen" | "rules";
  notice: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const payload = (await response.json()) as T | { error?: string };
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "error" in payload
        ? payload.error
        : undefined;
    throw new ApiError(message || `Yêu cầu thất bại (${response.status}).`, response.status);
  }
  return payload as T;
}

async function uploadAudio<T>(path: string, audio: Blob, language: Language): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "audio/wav",
      "X-Speech-Language": language,
    },
    body: audio,
  });
  const payload = (await response.json()) as T | { error?: string };
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "error" in payload ? payload.error : undefined;
    throw new ApiError(message || `Yêu cầu thất bại (${response.status}).`, response.status);
  }
  return payload as T;
}

function jsonBody(value: unknown): Pick<RequestInit, "body"> {
  return { body: JSON.stringify(value) };
}

export const api = {
  session: () => request<{ user: Account | null }>("/api/auth/session"),
  login: (email: string, password: string) =>
    request<{ user: Account }>("/api/auth/login", { method: "POST", ...jsonBody({ email, password }) }),
  verifyPassword: (password: string) =>
    request<{ ok: boolean }>("/api/auth/verify", { method: "POST", ...jsonBody({ password }) }),
  register: (name: string, email: string, password: string, childName: string) =>
    request<{ user: Account }>("/api/auth/register", {
      method: "POST",
      ...jsonBody({ name, email, password, childName }),
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST", ...jsonBody({}) }),
  updateLanguage: (language: Language) =>
    request<{ user: Account }>("/api/profile", { method: "PATCH", ...jsonBody({ language }) }),
  cards: () => request<{ cards: ApiCard[] }>("/api/cards"),
  preferences: () => request<{ preferences: Preferences }>("/api/preferences"),
  updatePreferences: (preferences: Preferences) =>
    request<{ preferences: Preferences }>("/api/preferences", {
      method: "PATCH",
      ...jsonBody(preferences),
    }),
  createCard: (card: CreateCardInput) =>
    request<{ card: ApiCard }>("/api/cards", { method: "POST", ...jsonBody(card) }),
  deleteCard: (id: string) =>
    request<{ deleted: boolean }>(`/api/cards/${encodeURIComponent(id)}`, { method: "DELETE" }),
  useCard: () => request<{ ok: boolean }>("/api/usage", { method: "POST", ...jsonBody({ kind: "aac" }) }),
  schedule: () => request<{ items: ScheduleItem[] }>("/api/schedule"),
  completeSchedule: (id: string, done: boolean) =>
    request<{ id: string; done: boolean }>(`/api/schedule/${encodeURIComponent(id)}`, {
      method: "PATCH",
      ...jsonBody({ done }),
    }),
  progress: () => request<Progress>("/api/progress"),
  partnerReply: (text: string, language: Language) =>
    request<PartnerReply>("/api/assistant/reply", {
      method: "POST",
      ...jsonBody({ text, language }),
    }),
  transcribeSpeech: (audio: Blob, language: Language) =>
    uploadAudio<{ text: string }>("/api/speech/transcribe", audio, language),
};

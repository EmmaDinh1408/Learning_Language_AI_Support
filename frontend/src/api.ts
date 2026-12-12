import { profileRequest } from "./profileContext";
export type Language = "vi" | "en";
export type CardKind = "pronoun" | "verb" | "noun" | "feeling";

export type Account = {
  id: string;
  name: string;
  email: string;
  childName: string;
  language: Language;
  authProvider?: "local" | "supabase";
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

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const connectionError = "Không thể kết nối máy chủ EVE cục bộ. Hãy kiểm tra backend rồi thử lại.";

async function fetchApi(path: string, init: RequestInit): Promise<Response> {
  try {
    const scoped = path.startsWith("/api/v2/") || path === "/api/auth/parent-pin";
    const options: RequestInit = { ...init, credentials: "same-origin" };
    return await fetch(path, scoped ? profileRequest(options) : options);
  } catch {
    throw new ApiError(connectionError, 0);
  }
}

function invalidResponse(response: Response): ApiError {
  const message = [502, 503, 504].includes(response.status)
    ? connectionError
    : `Máy chủ EVE trả về phản hồi không hợp lệ (${response.status}).`;
  return new ApiError(message, response.status);
}

async function readJson<T>(response: Response): Promise<T> {
  let payload: T | { error?: string };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw invalidResponse(response);
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "error" in payload
        ? payload.error
        : undefined;
    throw new ApiError(message || `Yêu cầu thất bại (${response.status}).`, response.status);
  }
  return payload as T;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchApi(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  return readJson<T>(response);
}

async function uploadAudio<T>(path: string, audio: Blob, language: Language, signal?: AbortSignal): Promise<T> {
  const response = await fetchApi(path, {
    method: "POST",
    headers: {
      "Content-Type": "audio/wav",
      "X-Speech-Language": language,
    },
    body: audio,
    signal,
  });
  return readJson<T>(response);
}

async function synthesizeSpeech(text: string, device = false, signal?: AbortSignal, language: Language = "vi"): Promise<Blob> {
  const response = await fetchApi(device ? "/api/v2/speech/synthesize" : "/api/speech/synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language }),
    signal,
  });
  if (!response.ok) await readJson(response);
  if (response.headers.get("Content-Type")?.split(";")[0] !== "audio/wav") {
    throw invalidResponse(response);
  }
  return response.blob();
}

function jsonBody(value: unknown): Pick<RequestInit, "body"> {
  return { body: JSON.stringify(value) };
}

export const api = {
  session: () => request<{ user: Account | null }>("/api/auth/session"),
  login: (email: string, password: string, language: Language = "vi") =>
    request<{ user: Account }>("/api/auth/login", { method: "POST", ...jsonBody({ email, password, language }) }),
  updateProfile: (profile: Pick<Account, "name" | "childName" | "language">) =>
    request<{ user: Account }>("/api/profile", { method: "PATCH", ...jsonBody(profile) }),
  changePassword: (currentPassword: string, newPassword: string, language: Language = "vi") =>
    request<{ ok: boolean }>("/api/auth/password", {
      method: "POST",
      ...jsonBody({ currentPassword, newPassword, language }),
    }),
  requestPasswordReset: (email: string, language: Language = "vi") =>
    request<{ ok: boolean; message: string }>("/api/auth/recover", {
      method: "POST", ...jsonBody({ email, language }),
    }),
  resendConfirmation: (email: string, language: Language = "vi") =>
    request<{ ok: boolean; message: string }>("/api/auth/resend-confirmation", {
      method: "POST", ...jsonBody({ email, language }),
    }),
  acceptAuthCallback: (accessToken: string, refreshToken: string, type: "signup" | "email", language: Language = "vi") =>
    request<{ user: Account }>("/api/auth/callback/session", {
      method: "POST", ...jsonBody({ accessToken, refreshToken, type, language }),
    }),
  acceptRecoverySession: (accessToken: string, refreshToken: string, language: Language = "vi") =>
    request<{ user: Account }>("/api/auth/recovery/session", {
      method: "POST", ...jsonBody({ accessToken, refreshToken, type: "recovery", language }),
    }),
  completePasswordRecovery: (newPassword: string, language: Language = "vi") =>
    request<{ ok: boolean }>("/api/auth/recovery/password", {
      method: "POST", ...jsonBody({ newPassword, language }),
    }),
  verifyPassword: (password: string) =>
    request<{ ok: boolean }>("/api/auth/verify", { method: "POST", ...jsonBody({ password }) }),
  parentPinStatus: () =>
    request<{ shared: boolean; configured: boolean }>("/api/auth/parent-pin/status"),
  authorizeParentPin: (pin: string, confirmation?: string, childName?: string) =>
    request<{ token: string }>("/api/auth/parent-pin", {
      method: "POST",
      ...jsonBody({ pin, confirmation, childName }),
    }),
  register: (name: string, email: string, password: string, childName: string, language: Language = "vi") =>
    request<{ user: Account }>("/api/auth/register", {
      method: "POST",
      ...jsonBody({ name, email, password, childName, language }),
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
  transcribeDeviceSpeech: (audio: Blob, language: Language, signal: AbortSignal) =>
    uploadAudio<{ text: string }>("/api/v2/speech/transcribe", audio, language, signal),
  synthesizeSpeech,
};

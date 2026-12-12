/**
 * Shared EVE Cloud AI Configuration & Provider Adapter (EVE 4.2.2 — Milestone C+).
 *
 * Strictly compatible with the 7 real Supabase Edge Function Secrets:
 *   1. AI_API_KEY
 *   2. EVE_AI_PROVIDER
 *   3. EVE_AI_MODEL
 *   4. EVE_AI_BASE_URL
 *   5. EVE_AI_FALLBACK_MODEL
 *   6. EVE_AI_SECONDARY_FALLBACK_MODEL
 *   7. EVE_AI_ADVANCED_MODEL
 *
 * Security guarantees:
 * - Never prints, logs, or returns API keys or secret values.
 * - Enforces HTTPS-only base URLs without embedded credentials/queries/fragments.
 * - Prevents duplicate /v1 or /chat/completions path segments.
 * - Never retries 400 / 401 / 403 / 422 provider errors.
 */

const VALID_PROVIDER_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const VALID_MODEL_RE = /^[a-z0-9][a-z0-9./_:-]{0,120}$/i;

const MODEL_ALIASES = new Map([
  ["gemini 3.5 flash lite", "gemini-3.5-flash-lite"],
  ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite"],
  ["gemini 3.1 flash lite", "gemini-3.1-flash-lite"],
  ["gemini-3.1-flash-lite", "gemini-3.1-flash-lite"],
  ["gemini 2.5 flash", "gemini-2.5-flash"],
  ["gemini-2.5-flash", "gemini-2.5-flash"],
  ["gemini 2.5 flash lite", "gemini-2.5-flash-lite"],
  ["gemini-2.5-flash-lite", "gemini-2.5-flash-lite"],
  ["gemma 4 26b", "gemma-4-26b-a4b-it"],
  ["gemma-4-26b-a4b-it", "gemma-4-26b-a4b-it"],
  ["gemini 4 hydrogen", "gemini-4-hydrogen"],
  ["gemini-4-hydrogen", "gemini-4-hydrogen"],
]);

const FRIENDLY_MODEL_NAMES = new Map([
  ["gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite"],
  ["gemini-3.1-flash-lite", "Gemini 3.1 Flash Lite"],
  ["gemini-2.5-flash", "Gemini 2.5 Flash"],
  ["gemini-2.5-flash-lite", "Gemini 2.5 Flash Lite"],
  ["gemma-4-26b-a4b-it", "Gemma 4 26B"],
  ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
]);

const PROVIDER_DEFAULT_BASE_URLS = new Map([
  ["openai", "https://api.openai.com/v1"],
  ["groq", "https://api.groq.com/openai/v1"],
  ["openrouter", "https://openrouter.ai/api/v1"],
]);

function firstNonEmpty(...values) {
  for (const val of values) {
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}

export function normalizeModelName(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().replace(/^models\//i, "");
  if (!cleaned) return "";
  const alias = MODEL_ALIASES.get(cleaned.toLowerCase());
  const resolved = alias || cleaned;
  return VALID_MODEL_RE.test(resolved) ? resolved : "";
}

export function friendlyAiModelLabel(model) {
  if (!model) return "Cloud AI";
  const mapped = FRIENDLY_MODEL_NAMES.get(model);
  if (mapped) return mapped;
  return model.replace(/^models\//i, "").slice(0, 80);
}

/**
 * Normalizes an HTTPS OpenAI-compatible base URL and produces the exact
 * `/chat/completions` endpoint without duplicating `/v1` or `/chat/completions`.
 */
export function normalizeChatCompletionsEndpoint(baseUrl) {
  const raw = (baseUrl || "").trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return null;
  }
  let path = parsed.pathname.replace(/\/+$/, "");
  // Prevent duplicate /chat/completions
  if (/\/chat\/completions$/i.test(path)) {
    parsed.pathname = path;
    return parsed.href;
  }
  // Collapse accidental duplicate /v1/v1
  path = path.replace(/(\/v1)+$/i, "/v1");
  parsed.pathname = `${path}/chat/completions`;
  return parsed.href;
}

/**
 * Resolves unified AI configuration from either Deno.env.get or a plain config object.
 * Supports all 7 real Supabase Secrets plus backward-compatible legacy keys.
 */
export function resolveAiConfig(envOrConfig, options = {}) {
  const get = typeof envOrConfig === "function"
    ? envOrConfig
    : (key) => (envOrConfig && typeof envOrConfig === "object" ? envOrConfig[key] : undefined);

  const preferAdvanced = Boolean(options.preferAdvanced);
  const rawProvider = firstNonEmpty(
    get("EVE_AI_PROVIDER"),
    get("provider"),
    get("EVE_CONTENT_STUDIO_PROVIDER"),
  ).toLowerCase();

  const rawBaseUrl = firstNonEmpty(
    get("EVE_AI_BASE_URL"),
    get("baseUrl"),
    get("apiUrl"),
  );

  let provider = rawProvider;
  if (!provider) {
    if (rawBaseUrl && !rawBaseUrl.includes("generativelanguage.googleapis.com")) {
      provider = "compatible";
    } else if (firstNonEmpty(get("OPENAI_API_KEY"), get("openaiKey")) && !firstNonEmpty(get("AI_API_KEY"), get("EVE_AI_API_KEY"), get("GEMINI_API_KEY"), get("geminiKey"))) {
      provider = "openai";
    } else {
      provider = "gemini";
    }
  }

  if (!VALID_PROVIDER_RE.test(provider) || provider === "offline") {
    return {
      ok: false,
      reason: "PROVIDER_NOT_CONFIGURED",
      provider: provider || "unconfigured",
      apiKey: "",
      baseUrl: "",
      endpoint: null,
      useGeminiNative: false,
      models: [],
    };
  }

  // Strict precedence: AI_API_KEY / EVE_AI_API_KEY first, then legacy provider-specific keys
  const apiKey = firstNonEmpty(
    get("EVE_AI_API_KEY"),
    get("AI_API_KEY"),
    get("apiKey"),
    provider === "openai" ? get("OPENAI_API_KEY") : get("GEMINI_API_KEY"),
    provider === "openai" ? get("openaiKey") : get("geminiKey"),
    get("GEMINI_API_KEY"),
    get("OPENAI_API_KEY"),
  );

  const primaryModel = normalizeModelName(firstNonEmpty(
    get("EVE_AI_MODEL"),
    get("model"),
    provider === "openai" ? get("EVE_CONTENT_STUDIO_OPENAI_MODEL") : get("EVE_CONTENT_STUDIO_GEMINI_MODEL"),
    provider === "openai" ? get("openaiModel") : get("geminiModel"),
  ));
  const fallbackModel = normalizeModelName(firstNonEmpty(
    get("EVE_AI_FALLBACK_MODEL"),
    get("fallbackModel"),
  ));
  const secondaryFallbackModel = normalizeModelName(firstNonEmpty(
    get("EVE_AI_SECONDARY_FALLBACK_MODEL"),
    get("secondaryFallbackModel"),
  ));
  const advancedModel = normalizeModelName(firstNonEmpty(
    get("EVE_AI_ADVANCED_MODEL"),
    get("advancedModel"),
  ));

  const orderedRaw = preferAdvanced
    ? [advancedModel, primaryModel, fallbackModel, secondaryFallbackModel]
    : [primaryModel, fallbackModel, secondaryFallbackModel, advancedModel];
  const models = orderedRaw.filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  // Determine whether to invoke Gemini native REST API vs OpenAI-compatible chat/completions
  const wantsOpenAiCompat =
    provider !== "gemini" ||
    (rawBaseUrl && /\/openai\/?$|\/chat\/completions$/i.test(rawBaseUrl));

  let endpoint = null;
  let useGeminiNative = false;

  if (wantsOpenAiCompat) {
    const resolvedBase = rawBaseUrl || PROVIDER_DEFAULT_BASE_URLS.get(provider) || "";
    endpoint = normalizeChatCompletionsEndpoint(resolvedBase);
    if (!endpoint) {
      return {
        ok: false,
        reason: "PROVIDER_NOT_CONFIGURED",
        provider,
        apiKey: "",
        baseUrl: rawBaseUrl,
        endpoint: null,
        useGeminiNative: false,
        models,
      };
    }
  } else {
    useGeminiNative = true;
    const base = rawBaseUrl
      ? rawBaseUrl.replace(/\/+$/, "")
      : "https://generativelanguage.googleapis.com/v1beta";
    try {
      const parsed = new URL(base);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        return {
          ok: false,
          reason: "PROVIDER_NOT_CONFIGURED",
          provider,
          apiKey: "",
          baseUrl: rawBaseUrl,
          endpoint: null,
          useGeminiNative: true,
          models,
        };
      }
      endpoint = base;
    } catch {
      return {
        ok: false,
        reason: "PROVIDER_NOT_CONFIGURED",
        provider,
        apiKey: "",
        baseUrl: rawBaseUrl,
        endpoint: null,
        useGeminiNative: true,
        models,
      };
    }
  }

  if (!apiKey || models.length === 0) {
    return {
      ok: false,
      reason: "PROVIDER_NOT_CONFIGURED",
      provider,
      apiKey: "",
      baseUrl: rawBaseUrl,
      endpoint,
      useGeminiNative,
      models,
    };
  }

  return {
    ok: true,
    reason: "CLOUD_READY",
    provider,
    apiKey,
    baseUrl: rawBaseUrl,
    endpoint,
    useGeminiNative,
    models,
    primaryModel: models[0],
  };
}

/**
 * Returns a strictly secret-free readiness summary for health checks.
 */
export function summarizeAiHealth(resolved) {
  return {
    state: resolved.ok ? "CLOUD_READY" : resolved.reason || "PROVIDER_NOT_CONFIGURED",
    provider: resolved.provider,
    modelsConfigured: resolved.models.length,
    primaryModel: resolved.models[0] || "",
    fallbackCount: Math.max(0, resolved.models.length - 1),
    mode: resolved.useGeminiNative ? "gemini_native" : "openai_compatible",
  };
}

/**
 * Invokes the configured upstream AI provider with deduplicated model fallback.
 * Never retries 400/401/403/422 errors; classifies auth, rate-limit, and timeout cleanly.
 */
export async function completeWithFallback({
  resolved,
  systemInstruction = "",
  prompt = "",
  messages = null,
  jsonMode = false,
  maxTokens = 2400,
  timeoutMs = 16_000,
  maxAttempts = 3,
  requestUpstream = fetch,
}) {
  if (!resolved || !resolved.ok) {
    return { ok: false, status: 503, errorCode: "PROVIDER_NOT_CONFIGURED" };
  }

  const deadline = Date.now() + timeoutMs;
  let lastStatus = 503;
  let lastErrorCode = "PROVIDER_UNAVAILABLE";
  let attempts = 0;

  for (const model of resolved.models) {
    if (attempts >= maxAttempts) break;
    const remaining = deadline - Date.now();
    if (remaining < 400) {
      lastStatus = 504;
      lastErrorCode = "PROVIDER_TIMEOUT";
      break;
    }
    attempts += 1;
    try {
      if (resolved.useGeminiNative) {
        const base = resolved.endpoint.replace(/\/models\/?$/i, "").replace(/\/+$/, "");
        const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
        const contents = Array.isArray(messages) && messages.length > 0
          ? messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: String(m.content || "") }],
          }))
          : [{ role: "user", parts: [{ text: prompt }] }];
        const payload = {
          ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
          contents,
          generationConfig: {
            maxOutputTokens: maxTokens,
            ...(jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        };
        const res = await requestUpstream(url, {
          method: "POST",
          headers: {
            "x-goog-api-key": resolved.apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          redirect: "error",
          signal: AbortSignal.timeout(remaining),
        });
        if (res.ok) {
          const data = await res.json();
          const parts = data?.candidates?.[0]?.content?.parts;
          const text = Array.isArray(parts)
            ? parts.filter((p) => !p?.thought && typeof p?.text === "string").map((p) => p.text).join(" ").trim()
            : "";
          if (text) {
            const actual = typeof data?.modelVersion === "string"
              ? data.modelVersion.replace(/^models\//, "")
              : model;
            return {
              ok: true,
              provider: resolved.provider,
              model: actual || model,
              modelLabel: friendlyAiModelLabel(model),
              text,
            };
          }
          lastStatus = 502;
          lastErrorCode = "INVALID_MODEL_OUTPUT";
          continue;
        }
        lastStatus = res.status;
        if (res.status === 401 || res.status === 403) {
          return { ok: false, status: res.status, errorCode: "PROVIDER_AUTH_ERROR" };
        }
        if (res.status === 400 || res.status === 422) {
          return { ok: false, status: res.status, errorCode: "PROVIDER_INVALID_REQUEST" };
        }
        if (res.status === 429) {
          lastErrorCode = "PROVIDER_RATE_LIMITED";
          continue; // Try fallback model if available
        }
        lastErrorCode = "PROVIDER_UNAVAILABLE";
      } else {
        const chatMessages = [];
        if (systemInstruction) chatMessages.push({ role: "system", content: systemInstruction });
        if (Array.isArray(messages) && messages.length > 0) {
          chatMessages.push(...messages);
        } else {
          chatMessages.push({ role: "user", content: prompt });
        }
        const payload = {
          model,
          messages: chatMessages,
          max_tokens: maxTokens,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        };
        const res = await requestUpstream(resolved.endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resolved.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          redirect: "error",
          signal: AbortSignal.timeout(remaining),
        });
        if (res.ok) {
          const data = await res.json();
          const rawContent = data?.choices?.[0]?.message?.content || "";
          const text = String(rawContent).replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
          if (text) {
            return {
              ok: true,
              provider: resolved.provider,
              model: data?.model || model,
              modelLabel: friendlyAiModelLabel(model),
              text,
            };
          }
          lastStatus = 502;
          lastErrorCode = "INVALID_MODEL_OUTPUT";
          continue;
        }
        lastStatus = res.status;
        if (res.status === 401 || res.status === 403) {
          return { ok: false, status: res.status, errorCode: "PROVIDER_AUTH_ERROR" };
        }
        if (res.status === 400 || res.status === 422) {
          return { ok: false, status: res.status, errorCode: "PROVIDER_INVALID_REQUEST" };
        }
        if (res.status === 429) {
          lastErrorCode = "PROVIDER_RATE_LIMITED";
          continue;
        }
        lastErrorCode = "PROVIDER_UNAVAILABLE";
      }
    } catch (err) {
      if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
        lastStatus = 504;
        lastErrorCode = "PROVIDER_TIMEOUT";
        continue;
      }
      lastStatus = 503;
      lastErrorCode = "PROVIDER_UNAVAILABLE";
    }
  }

  return { ok: false, status: lastStatus, errorCode: lastErrorCode };
}

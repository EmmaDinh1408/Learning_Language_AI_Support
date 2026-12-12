const VALID_GEMINI_MODEL = /^gemini-[a-z0-9][a-z0-9.-]{1,60}$/;

const MODEL_LABELS = new Map([
  ["gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite"],
  ["gemini-3.1-flash-lite", "Gemini 3.1 Flash Lite"],
  ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
]);

export function isAllowedGeminiModel(value) {
  return typeof value === "string" && VALID_GEMINI_MODEL.test(value.trim());
}

export function normalizeGeminiModel(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (VALID_GEMINI_MODEL.test(trimmed)) return trimmed;
  const normalized = trimmed.toLowerCase().replace(/\s+/g, "-");
  return VALID_GEMINI_MODEL.test(normalized) ? normalized : "";
}

export function friendlyGeminiLabel(modelId) {
  if (typeof modelId !== "string") return "Gemini";
  const clean = modelId.trim();
  return MODEL_LABELS.get(clean) ?? clean;
}

function parseRetryAfter(value) {
  if (!value) return 0;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(86400, Math.max(0, seconds)) : 0;
}

export function createGeminiAdapter({ apiKey, checkedFetch }) {
  const key = (apiKey || "").trim();
  if (!key) return null;

  return {
    provider: "gemini",
    async complete({ model, systemInstruction, history, text, maxTokens, timeoutMs }) {
      const cleanModel = (model || "").trim();
      if (!isAllowedGeminiModel(cleanModel)) {
        return { ok: false, status: 400, failureType: "invalid_model", after: 0, rawText: "", actualModel: null };
      }

      const contents = [
        ...history.flatMap((turn) => [
          { role: "user", parts: [{ text: turn.child }] },
          { role: "model", parts: [{ text: turn.eve }] },
        ]),
        { role: "user", parts: [{ text }] },
      ];

      let status = 0;
      let after = 0;
      let failureType;
      let result = null;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`;

      try {
        const response = await checkedFetch(endpoint, {
          method: "POST",
          headers: {
            "x-goog-api-key": key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              maxOutputTokens: maxTokens,
              temperature: 0.4,
              thinkingConfig: { thinkingLevel: cleanModel === "gemini-4-hydrogen" ? "LOW" : "MINIMAL" },
            },
          }),
        }, timeoutMs);
        status = response.status;
        after = parseRetryAfter(response.headers.get("Retry-After"));
        if (response.ok) {
          result = await response.json();
        } else {
          void response.body?.cancel().catch(() => undefined);
        }
      } catch (failure) {
        failureType = failure?.name === "TimeoutError" || failure?.name === "AbortError"
          ? "timeout"
          : status === 200 ? "invalid_json" : "network";
        if (failureType !== "invalid_json") status = 0;
      }

      const rawVersion = result?.modelVersion?.replace?.(/^models\//, "");
      const verifiedModel = isAllowedGeminiModel(rawVersion) && (rawVersion === cleanModel || rawVersion.startsWith(`${cleanModel}-`))
        ? rawVersion
        : (status === 200 ? cleanModel : null);
      const candidate = result?.candidates?.[0];
      const finishReason = candidate?.finishReason ?? null;
      const rawText = finishReason === "STOP" && Array.isArray(candidate?.content?.parts)
        ? candidate.content.parts
          .filter((part) => !part?.thought && typeof part?.text === "string")
          .map((part) => part.text)
          .join(" ")
          .replace(/<think>[\s\S]*?<\/think>/gi, " ")
          .replace(/\s+/g, " ")
          .trim()
        : "";
      const usage = result?.usageMetadata ? {
        promptTokens: Number(result.usageMetadata.promptTokenCount) || 0,
        completionTokens: Number(result.usageMetadata.candidatesTokenCount) || 0,
        totalTokens: Number(result.usageMetadata.totalTokenCount) || 0,
      } : null;

      return {
        ok: status === 200 && Boolean(rawText),
        status,
        failureType,
        after,
        rawText,
        actualModel: verifiedModel,
        finishReason,
        usage,
      };
    },
  };
}

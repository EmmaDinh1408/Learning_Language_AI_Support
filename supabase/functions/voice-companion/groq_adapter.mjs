const GROQ_HOST = "api.groq.com";
const VALID_GROQ_MODEL = /^(?:qwen\/[a-z0-9][a-z0-9._-]{1,60}|openai\/gpt-oss-[a-z0-9._-]{1,40})$/;

export function isAllowedGroqModel(value) {
  return typeof value === "string" && VALID_GROQ_MODEL.test(value.trim());
}

export function normalizeGroqEndpoint(rawUrl) {
  const input = (rawUrl || "https://api.groq.com/openai/v1").trim();
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== GROQ_HOST || parsed.port
      || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return null;
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (cleanPath === "/openai/v1") {
    parsed.pathname = "/openai/v1/chat/completions";
    return parsed.href;
  }
  if (cleanPath === "/openai/v1/chat/completions") {
    parsed.pathname = cleanPath;
    return parsed.href;
  }
  return null;
}

export function stripReasoning(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, " ")
    .replace(/<think>[\s\S]*$/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function friendlyModelLabel(modelId) {
  if (typeof modelId !== "string") return "GroqCloud";
  if (modelId.startsWith("qwen/")) return `GroqCloud Qwen (${modelId.slice(5)})`;
  if (modelId.startsWith("openai/gpt-oss-")) return `GroqCloud GPT-OSS (${modelId.slice(15)})`;
  return modelId;
}

export function createGroqAdapter({ apiKey, apiUrl, checkedFetch }) {
  const key = (apiKey || "").trim();
  const endpoint = normalizeGroqEndpoint(apiUrl);
  if (!key || !endpoint) return null;

  return {
    provider: "groq",
    endpoint,
    async complete({ model, systemInstruction, history, text, maxTokens, timeoutMs }) {
      if (!isAllowedGroqModel(model)) {
        return { ok: false, status: 400, failureType: "invalid_model", after: 0, rawText: "", actualModel: null };
      }
      const messages = [
        { role: "system", content: systemInstruction },
        ...history.flatMap((turn) => [
          { role: "user", content: turn.child },
          { role: "assistant", content: turn.eve },
        ]),
        { role: "user", content: text },
      ];
      let status = 0;
      let after = 0;
      let failureType;
      let result = null;
      try {
        const response = await checkedFetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages,
            max_completion_tokens: maxTokens,
            temperature: 0.4,
            stream: false,
          }),
        }, timeoutMs);
        status = response.status;
        const retryHeader = response.headers.get("Retry-After");
        if (retryHeader) {
          const parsedAfter = /^\d+$/.test(retryHeader)
            ? Number(retryHeader)
            : Math.ceil((Date.parse(retryHeader) - Date.now()) / 1000);
          after = Number.isFinite(parsedAfter) ? Math.min(86400, Math.max(0, parsedAfter)) : 0;
        }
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

      const choice = result?.choices?.[0];
      const finishReason = choice?.finish_reason ?? null;
      const content = finishReason === "stop" && typeof choice?.message?.content === "string"
        ? stripReasoning(choice.message.content)
        : "";
      const actualModel = typeof result?.model === "string" && isAllowedGroqModel(result.model)
        ? result.model.trim()
        : (status === 200 ? model : null);
      const usage = result?.usage ? {
        promptTokens: Number(result.usage.prompt_tokens) || 0,
        completionTokens: Number(result.usage.completion_tokens) || 0,
        totalTokens: Number(result.usage.total_tokens) || 0,
      } : null;

      return {
        ok: status === 200 && Boolean(content),
        status,
        failureType,
        after,
        rawText: content,
        actualModel,
        finishReason,
        usage,
      };
    },
  };
}

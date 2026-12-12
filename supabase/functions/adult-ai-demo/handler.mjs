const samples = {
  banana: { vi: "Vỏ chuối chín màu gì?", en: "What color is a ripe banana peel?" },
  cat: { vi: "Con mèo kêu như thế nào?", en: "What sound does a cat make?" },
  turn: { vi: "Gợi ý một trò chơi đơn giản để tập chờ đến lượt.", en: "Suggest a simple turn-taking game." },
  choice: { vi: "Gợi ý một cách tập chọn giữa hai đồ vật.", en: "Suggest a way to practice choosing between two objects." },
};
const unwanted = /https?:|www\.|@|\d{4,}|địa chỉ|số điện thoại|mật khẩu|phone number|password|home address/i;
const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (status) => reply(status, { status: "unavailable" });
const providerBaseUrls = new Map([
  ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai"],
]);
const retryable = new Set([502, 503, 504]);
const modelNames = new Map([
  ["gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite"],
  ["gemini-3.1-flash-lite", "Gemini 3.1 Flash Lite"],
  ["gemma-4-26b-a4b-it", "Gemma 4 26B"],
  ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
]);
const validModel = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9.-]{0,100}$/.test(value);

function retryAfter(value) {
  if (!value) return 0;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(86400, Math.max(0, seconds)) : 0;
}

async function routeGemini(checkedFetch, rpc, cloud, payload, deadline, accept) {
  const models = [cloud.model, cloud.fallbackModel, cloud.secondaryFallbackModel, cloud.advancedModel]
    .filter((model, index, all) => validModel(model) && all.indexOf(model) === index);
  let attempt = 0;
  let limited = false;
  let invalid = false;
  for (const [rank, model] of models.entries()) {
    if (attempt >= 3) break;
    const isGemma = model.startsWith("gemma-");
    // Prefer changing models to retrying the primary. The last model may retry once within the 3-attempt cap.
    for (let localAttempt = 0; localAttempt < (rank === models.length - 1 ? 2 : 1); localAttempt++) {
      if (attempt >= 3 || deadline - Date.now() < 2200) break;
      const reserve = await rpc("eve_ai_reserve", { model_id: model, token_budget: isGemma ? 2048 : 4096 });
      if (reserve === "project_limit") return { status: 429 };
      if (reserve !== "ok") {
        limited ||= reserve === "model_limit";
        console.info("eve-ai model skipped", { provider: "gemini", model, decision: ["circuit", "disabled", "model_limit"].includes(reserve) ? reserve : "unavailable" });
        break;
      }
      attempt++;
      const start = Date.now();
      let status = 0;
      let after = 0;
      let result;
      let actual;
      let failureType;
      try {
        const generationConfig = {
          ...payload.generationConfig,
          ...(isGemma && { maxOutputTokens: 512 }),
          ...(model.startsWith("gemini-") && modelNames.has(model) && {
            thinkingConfig: { thinkingLevel: model === "gemini-4-hydrogen" ? "LOW" : "MINIMAL" },
          }),
        };
        const response = await checkedFetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": cloud.apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, generationConfig }),
        }, Math.max(1, Math.min(isGemma ? 8500 : 5300, deadline - Date.now())));
        status = response.status;
        after = retryAfter(response.headers.get("Retry-After"));
        if (response.ok) {
          result = await response.json();
          actual = result?.modelVersion?.replace?.(/^models\//, "");
        } else {
          void response.body?.cancel().catch(() => undefined);
        }
      } catch (failure) {
        failureType = failure?.name === "TimeoutError" || failure?.name === "AbortError"
          ? "timeout" : status === 200 ? "invalid_json" : "network";
        if (failureType !== "invalid_json") status = 0;
      }
      const verified = validModel(actual) && (actual === model || actual.startsWith(model + "-"));
      const candidate = result?.candidates?.[0];
      const text = candidate?.finishReason === "STOP" && Array.isArray(candidate.content?.parts)
        ? candidate.content.parts.filter((part) => !part?.thought && typeof part?.text === "string").map((part) => part.text).join(" ")
        : "";
      const accepted = status === 200 && verified ? accept(text) : "";
      console.info("eve-ai Gemini attempt", {
        provider: "gemini", model, actualModel: verified ? actual : null, status,
        latencyMs: Date.now() - start, attempt, fallback: rank > 0, retry: localAttempt > 0, accepted: Boolean(accepted),
        failureType, finish: ["STOP", "MAX_TOKENS", "SAFETY"].includes(candidate?.finishReason) ? candidate.finishReason : null,
        visibleChars: text.length,
      });
      await rpc("eve_ai_record", { model_id: model, outcome: status, wait_seconds: after }).catch(() => undefined);
      if (accepted) return { text: accepted, model: actual, modelLabel: modelNames.get(model) ?? model };
      if (status === 401 || status === 403) return { status: 503 };
      limited ||= status === 429;
      invalid ||= status === 200;
      const canRetry = !after && (status === 0 || retryable.has(status));
      if (canRetry && deadline - Date.now() >= 2400) {
        await new Promise((resolve) => setTimeout(resolve, 180 * 2 ** (attempt - 1) + Math.random() * 100));
      }
      if (!canRetry) break;
    }
  }
  return { status: invalid ? 502 : limited ? 429 : 503 };
}

async function discoverGemini(checkedFetch, cloud) {
  const models = [];
  let pageToken = "";
  do {
    const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await checkedFetch(url.href, { headers: { "x-goog-api-key": cloud.apiKey } }, 3500);
    if (!response.ok) {
      console.warn("adult-ai-demo Gemini Models API", { status: response.status });
      return error(503);
    }
    const result = await response.json();
    const rows = result?.models ?? [];
    for (const model of rows) {
      if (typeof model.displayName !== "string" || typeof model.name !== "string" ||
          !/^models\/[a-z0-9][a-z0-9.-]{0,100}$/.test(model.name)) continue;
      const name = model.displayName.toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (!name.includes("gemini35flashlite") && !name.includes("gemini31flashlite") && !name.includes("gemini4hydrogen") && !name.includes("gemma426b")) continue;
      models.push({
        id: model.name.slice(7), displayName: model.displayName,
        generateContent: model.supportedGenerationMethods?.includes("generateContent") === true,
      });
    }
    if (typeof result.nextPageToken !== "string" || !result.nextPageToken || models.length > 20 || pageToken) break;
    pageToken = result.nextPageToken;
  } while (pageToken);
  return reply(200, { status: "ok", models });
}

async function complete(checkedFetch, cloud, payload) {
  const options = {
    method: "POST", headers: { Authorization: "Bearer " + cloud.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await checkedFetch(cloud.endpoint, options, attempt === 0 ? 6500 : 4500);
      if (response.ok) return { response };
      const status = response.status;
      void response.body?.cancel().catch(() => undefined);
      console.warn("adult-ai-demo upstream HTTP", { provider: cloud.provider, status, attempt: attempt + 1 });
      if (attempt === 1 || !retryable.has(status)) return { status: status === 429 ? 429 : 503 };
    } catch (failure) {
      const timeout = failure?.name === "TimeoutError" || failure?.name === "AbortError";
      console.warn("adult-ai-demo upstream transport", { provider: cloud.provider, timeout, attempt: attempt + 1 });
      if (attempt === 1) return { status: 503 };
    }
    await new Promise((resolve) => setTimeout(resolve, 180 * 2 ** attempt + Math.random() * 100));
  }
}

function cloudSettings(config) {
  const configuredBase = config.baseUrl?.trim();
  const provider = config.provider?.trim().toLowerCase() || (configuredBase ? "compatible" : "openai");
  const baseUrl = configuredBase || providerBaseUrls.get(provider);
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(provider) || provider === "offline") return null;
  if (!baseUrl && provider !== "openai") return null;
  const apiKey = (config.apiKey ?? (baseUrl ? undefined : config.openaiKey))?.trim();
  const model = (config.model ?? (baseUrl ? undefined : config.openaiModel))?.trim();
  if (!apiKey || !model) return null;
  if (provider === "gemini") return validModel(model)
    ? {
      provider, apiKey, model,
      fallbackModel: config.fallbackModel?.trim(),
      secondaryFallbackModel: config.secondaryFallbackModel?.trim(),
      advancedModel: config.advancedModel?.trim(),
    } : null;
  if (!baseUrl) return { provider, apiKey, model, endpoint: "https://api.openai.com/v1/responses", responses: true };

  let url;
  try { url = new URL(baseUrl); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
  url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
  return { provider, apiKey, model, endpoint: url.href, responses: false };
}

function answerText(result, responses) {
  if (!responses) {
    const choice = result?.choices?.[0];
    return choice?.finish_reason === "stop" && typeof choice.message?.content === "string"
      ? choice.message.content : "";
  }
  if (result?.status !== "completed" || !Array.isArray(result.output)) return "";
  return result.output.filter((item) => item?.type === "message" && Array.isArray(item.content))
    .flatMap((item) => item.content)
    .filter((part) => part?.type === "output_text" && typeof part.text === "string")
    .map((part) => part.text).join(" ");
}

async function readInput(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      size += value.length;
      if (size > 1024) {
        void reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } catch { return null; }
}

export function makeHandler(config, requestUpstream = fetch) {
  const cloud = cloudSettings(config);
  return async (request) => {
    const deadline = Date.now() + 14500;
    if (request.method !== "POST") return error(405);
    const authorization = request.headers.get("Authorization") ?? "";
    if (!/^Bearer [A-Za-z0-9_.-]+$/.test(authorization) || authorization.length > 8192) return error(401);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return error(415);
    const body = await readInput(request);
    const action = body?.action;
    const demo = action === "demo";
    const discovery = action === "models";
    if (!body || typeof body !== "object" || Array.isArray(body) || (!demo && !discovery && action !== "health")
        || Object.keys(body).length !== (demo ? 3 : 1)
        || (demo && (!Object.hasOwn(samples, body.sample) || !["vi", "en"].includes(body.locale)))) return error(400);
    if (!config.url || !config.serviceKey || !config.anonKey) return error(503);
    const checkedFetch = (url, init, time) => requestUpstream(url,
      { ...init, redirect: "error", signal: AbortSignal.timeout(time) });
    const rpc = async (name, body) => {
      const response = await checkedFetch(config.url + "/rest/v1/rpc/" + name, {
        method: "POST", headers: { apikey: config.serviceKey,
          ...(!config.serviceKey.startsWith("sb_secret_") && { Authorization: "Bearer " + config.serviceKey }),
          "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }, Math.max(1, Math.min(2500, deadline - Date.now())));
      return response.ok ? await response.json() : null;
    };
    try {
      const auth = await checkedFetch(config.url + "/auth/v1/user",
        { headers: { apikey: config.anonKey, Authorization: authorization } }, 2500);
      if (!auth.ok) return error(auth.status === 401 || auth.status === 403 ? 401 : 503);
      const user = await auth.json();
      if (typeof user.id !== "string" || !/^[0-9a-f-]{36}$/.test(user.id)) return error(401);
      if (!cloud && demo) return error(503);
      const decision = await rpc("eve_adult_demo_access", { account: user.id, reserve: demo || discovery });
      if (decision === "denied") return error(403);
      if (decision === "limit") return error(429);
      if (decision !== "ok") return error(503);
      if (discovery) return cloud?.provider === "gemini" ? await discoverGemini(checkedFetch, cloud) : error(503);
      if (!demo) return cloud ? reply(200, { status: "configured" }) : error(503);

      const language = body.locale === "vi" ? "Vietnamese" : "English";
      const choiceHint = body.sample === "choice"
        ? body.locale === "vi"
          ? " Tell the caregiver to offer two objects and ask the child to choose one by pointing or naming it. Include the exact phrase “chọn một”."
          : " Tell the caregiver to offer two objects and ask the child to choose one by pointing or naming it. Include the exact phrase “choose one”."
        : "";
      const instructions = `Answer this fictional EVE demo in one short sentence of at most 200 characters in ${language}. Use plain text without links or personal information.${choiceHint}`;
      const input = samples[body.sample][body.locale];
      const expected = {
        banana: { vi: /\bvàng\b/i, en: /\byellow\b/i },
        cat: { vi: /meo|miu/i, en: /meow/i },
        turn: { vi: /lượt|luân phiên/i, en: /turn|alternat/i },
        choice: { vi: /chọn\s+một/i, en: /\bchoose\s+one\b/i },
      }[body.sample][body.locale];
      const accept = (value) => {
        const text = value.replace(/\s+/g, " ").trim();
        return text && text.length <= 240 && !unwanted.test(text) && expected.test(text) ? text : "";
      };
      if (cloud.provider === "gemini") {
        const claimed = await rpc("eve_ai_claim", { account: user.id, task_key: body.locale + ":" + body.sample });
        if (claimed !== true) return error(claimed === false ? 429 : 503);
        const result = await routeGemini(checkedFetch, rpc, cloud, {
          systemInstruction: { parts: [{ text: instructions }] },
          contents: [{ role: "user", parts: [{ text: input }] }],
          generationConfig: { maxOutputTokens: 2048 },
        }, deadline, accept);
        return result.text ? reply(200, { status: "ok", provider: "gemini", ...result }) : error(result.status);
      }
      const payload = cloud.responses
        ? { model: cloud.model, store: false, max_output_tokens: 120, instructions, input }
        : { model: cloud.model, max_tokens: 120, messages: [
          { role: "system", content: instructions }, { role: "user", content: input },
        ] };
      const { response, status } = await complete(checkedFetch, cloud, payload);
      if (!response) return error(status);
      const result = await response.json();
      const text = accept(answerText(result, cloud.responses));
      if (!text) {
        const finish = cloud.responses ? result?.status : result?.choices?.[0]?.finish_reason;
        console.warn("adult-ai-demo invalid provider output", {
          provider: cloud.provider,
          finish: ["stop", "length", "completed", "incomplete", "content_filter"].includes(finish) ? finish : "other",
          visibleChars: text.length,
        });
        return error(502);
      }
      return reply(200, { status: "ok", text, provider: cloud.provider });
    } catch { return error(503); }
  };
}

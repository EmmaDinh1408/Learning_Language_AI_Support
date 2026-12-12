import { completeWithFallback, resolveAiConfig, summarizeAiHealth } from "../_shared/ai-config.mjs";

const JOB_TYPES = new Set(["topic_pack", "scenario_pack", "lesson_pack", "weekly_pack", "sentence_pattern_pack"]);
const AGE_GROUPS = new Set(["3-5", "6-8", "9-10"]);
const CARD_KINDS = new Set(["noun", "verb", "pronoun", "feeling"]);
const POS_TYPES = new Set([
  "noun", "verb", "pronoun", "adjective", "adverb", "feeling",
  "preposition", "conjunction", "question", "social", "location", "time", "quantity",
]);
const LING_RELATIONS = new Set([
  "BELONGS_TO", "RELATED_TO", "CAN_PERFORM", "CAN_BE_OBJECT_OF", "HAS_WORD_SENSE",
  "EXPRESSES", "TYPICALLY_FOLLOWS", "USED_IN_CONTEXT", "SUPPORTS_INTENT",
  "HAS_SEMANTIC_ROLE", "SUITABLE_FOR_LEARNING_CONTEXT",
]);
const SAFE_ICONS = new Set([
  "sparkles", "heart", "apple", "milk", "coffee", "laugh", "game", "moon",
  "sun", "person", "leaf", "book", "music", "home", "school", "star", "paw", "car",
]);
const SAFE_COLORS = new Set(["sky", "mint", "amber", "lavender", "coral", "teal", "sage", "rose"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT_RE = /^Bearer ([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{8,})$/;
const PII_OR_UNSAFE_RE = /(https?:\/\/|www\.|@|\d{4,}|cccd|cmnd|mat khau|password|so dien thoai|dia chi|tu tu|vu khi|ma tuy|18\+|jailbreak|system prompt)/i;

const jsonReply = (status, body, extraHeaders = {}) => Response.json(body, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders },
});

function foldVi(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function decodeJwtPayload(segment) {
  try {
    const padded = segment.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((segment.length + 3) % 4);
    const decoded = atob(padded);
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

export function validateInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (body.action === "health") {
    return { action: "health" };
  }
  const jobType = body.jobType ?? "topic_pack";
  if (!JOB_TYPES.has(jobType)) return null;
  if (typeof body.topicPrompt !== "string") return null;
  const topicPrompt = body.topicPrompt.replace(/\s+/g, " ").trim();
  if (topicPrompt.length < 2 || topicPrompt.length > 80) return null;
  if (PII_OR_UNSAFE_RE.test(foldVi(topicPrompt))) return null;
  const ageGroup = AGE_GROUPS.has(body.ageGroup) ? body.ageGroup : "3-5";
  const cardCount = Math.min(20, Math.max(4, Math.trunc(Number(body.cardCount) || 12)));
  const scenarioTurns = Math.min(20, Math.max(3, Math.trunc(Number(body.scenarioTurns) || 5)));
  const bilingual = body.bilingual !== false;
  const requestedOwnerId = typeof body.ownerId === "string" && UUID_RE.test(body.ownerId) ? body.ownerId : null;
  return { action: "generate", jobType, topicPrompt, ageGroup, cardCount, scenarioTurns, bilingual, requestedOwnerId };
}

function buildPrompt(input) {
  return [
    "You are an educational bilingual (Vietnamese + English) AAC & Linguistic Knowledge Graph content designer for autistic children aged 3-10.",
    "Return ONLY valid JSON matching this schema with NO markdown fences and NO prose:",
    '{"topic":{"vi":"","en":"","icon":"sparkles","color":"teal","description":"","contexts":["home"]},"cards":[{"vi":"","en":"","kind":"noun|verb|pronoun|feeling","pos":"noun|verb|adjective|feeling","semanticType":"object|animal|food|drink|action|person|place|feeling","semanticRoles":["agent|object|location"],"meaningVi":"","meaningEn":"","wordSenses":[{"senseVi":"","senseEn":"","context":""}],"contexts":["home"],"icon":"sparkles"}],"relations":[{"sourceVi":"","relation":"CAN_PERFORM|CAN_BE_OBJECT_OF|RELATED_TO|TYPICALLY_FOLLOWS|USED_IN_CONTEXT|EXPRESSES","targetVi":"","locale":"vi"}],"phrases":[{"vi":"","en":"","context":"","intent":"request|describe|feeling|question"}],"sampleSentences":[{"vi":"","en":"","context":""}],"sentencePatterns":[{"patternVi":"","patternEn":"","tokensVi":[],"tokensEn":[],"intent":"request|describe|feeling|question","difficulty":1}],"lesson":{"titleVi":"","titleEn":"","summaryVi":"","summaryEn":"","difficulty":1,"estimatedMin":3,"steps":[{"kind":"listen_new_word|image_recognition|listen_and_pick|aac_card_review","promptVi":"","promptEn":""}]},"scenario":{"vi":"","en":"","difficulty":1,"entryNodeId":"n1","nodes":[{"id":"n1","kind":"prompt","vi":"","en":"","segment":"Bước 1","options":[{"id":"o1","vi":"","en":"","replyVi":"","replyEn":"","nextNodeId":"n_end"}]},{"id":"n_end","kind":"ending","vi":"","en":"","segment":"Kết thúc","options":[]}]}}',
    `Topic request: "${input.topicPrompt}". Target age group: ${input.ageGroup}.`,
    `Generate ${input.jobType === "topic_pack" ? input.cardCount : 0} unique, strictly ON-TOPIC, child-friendly AAC cards (never pad with generic unrelated actions if the topic is a concrete category like Animals or Fruits) with clear grammatical POS, semantic roles, natural bilingual phrases, 3-6 sentencePatterns (card sequence patterns for child sentence-building), and 2-6 sampleSentences.`,
    `Generate a ${input.scenarioTurns}-node multi-turn gentle communication scenario ending cleanly at "n_end".`,
    input.bilingual ? "Include natural, concise Vietnamese AND English labels." : "Focus on natural Vietnamese labels.",
    "Strict safety: no scary, violent, adult romantic/sexual, medical diagnostic, or personally identifiable content. Use warm, everyday wording.",
  ].join("\n");
}

function extractJsonText(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
}

function safeClean(value, maxLen) {
  const cleaned = String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
  if (!cleaned || PII_OR_UNSAFE_RE.test(foldVi(cleaned))) return "";
  return cleaned;
}

export function sanitizeDraft(rawDraft, input) {
  if (!rawDraft || typeof rawDraft !== "object" || Array.isArray(rawDraft)) return null;
  const hasCoreSection =
    (rawDraft.topic && typeof rawDraft.topic === "object") ||
    Array.isArray(rawDraft.cards) ||
    Array.isArray(rawDraft.sentencePatterns) ||
    (rawDraft.lesson && typeof rawDraft.lesson === "object") ||
    (rawDraft.scenario && typeof rawDraft.scenario === "object");
  if (!hasCoreSection) return null;

  const topicRaw = rawDraft.topic && typeof rawDraft.topic === "object" ? rawDraft.topic : {};
  const topicVi = safeClean(topicRaw.vi || input.topicPrompt, 50) || input.topicPrompt;
  const topicEn = safeClean(topicRaw.en || (input.bilingual ? input.topicPrompt : ""), 50);
  const topicContexts = Array.isArray(topicRaw.contexts)
    ? topicRaw.contexts.map((c) => safeClean(c, 32)).filter(Boolean).slice(0, 6)
    : [];
  const topic = {
    vi: topicVi,
    en: topicEn,
    icon: SAFE_ICONS.has(topicRaw.icon) ? topicRaw.icon : "sparkles",
    color: SAFE_COLORS.has(topicRaw.color) ? topicRaw.color : "teal",
    description: safeClean(topicRaw.description || "", 160),
    contexts: topicContexts,
    selected: true,
  };

  const cards = [];
  const seen = new Set();
  for (const item of Array.isArray(rawDraft.cards) ? rawDraft.cards.slice(0, 20) : []) {
    if (!item || typeof item !== "object") continue;
    const vi = safeClean(item.vi || "", 60);
    if (!vi) continue;
    const key = vi.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = CARD_KINDS.has(item.kind) ? item.kind : "noun";
    const pos = POS_TYPES.has(item.pos) ? item.pos : kind;
    const semanticRoles = Array.isArray(item.semanticRoles)
      ? item.semanticRoles.map((r) => safeClean(r, 24)).filter(Boolean).slice(0, 4)
      : [];
    const wordSenses = Array.isArray(item.wordSenses)
      ? item.wordSenses
          .filter((s) => s && typeof s === "object")
          .map((s) => ({
            senseVi: safeClean(s.senseVi || "", 60),
            senseEn: safeClean(s.senseEn || "", 60),
            context: safeClean(s.context || "", 32),
          }))
          .filter((s) => s.senseVi)
          .slice(0, 3)
      : [];
    const contexts = Array.isArray(item.contexts)
      ? item.contexts.map((c) => safeClean(c, 32)).filter(Boolean).slice(0, 5)
      : [];
    cards.push({
      tempId: `card_${cards.length + 1}`,
      vi,
      en: safeClean(item.en || "", 60),
      kind,
      pos,
      semanticType: safeClean(item.semanticType || kind, 32) || kind,
      semanticRoles,
      meaningVi: safeClean(item.meaningVi || "", 100),
      meaningEn: safeClean(item.meaningEn || "", 100),
      wordSenses,
      contexts,
      icon: SAFE_ICONS.has(item.icon) ? item.icon : "sparkles",
      selected: true,
    });
  }

  const relations = [];
  for (const rel of Array.isArray(rawDraft.relations) ? rawDraft.relations.slice(0, 40) : []) {
    if (!rel || typeof rel !== "object") continue;
    const sourceVi = safeClean(rel.sourceVi || rel.source || "", 60);
    const targetVi = safeClean(rel.targetVi || rel.target || "", 60);
    const relation = String(rel.relation || "").trim().toUpperCase();
    if (!sourceVi || !targetVi || !LING_RELATIONS.has(relation)) continue;
    relations.push({
      sourceVi,
      relation,
      targetVi,
      locale: rel.locale === "en" ? "en" : "vi",
      selected: true,
    });
  }

  const phrases = [];
  for (const ph of Array.isArray(rawDraft.phrases) ? rawDraft.phrases.slice(0, 16) : []) {
    if (!ph || typeof ph !== "object") continue;
    const vi = safeClean(ph.vi || "", 100);
    if (!vi) continue;
    phrases.push({
      vi,
      en: safeClean(ph.en || "", 100),
      context: safeClean(ph.context || "", 32),
      intent: safeClean(ph.intent || "request", 24) || "request",
      selected: true,
    });
  }

  const sampleSentences = [];
  for (const sent of Array.isArray(rawDraft.sampleSentences) ? rawDraft.sampleSentences.slice(0, 12) : []) {
    if (!sent || typeof sent !== "object") continue;
    const vi = safeClean(sent.vi || "", 140);
    if (!vi) continue;
    sampleSentences.push({
      vi,
      en: safeClean(sent.en || "", 140),
      context: safeClean(sent.context || "", 32),
      selected: true,
    });
  }

  const sentencePatterns = [];
  for (const pat of Array.isArray(rawDraft.sentencePatterns) ? rawDraft.sentencePatterns.slice(0, 12) : []) {
    if (!pat || typeof pat !== "object") continue;
    const patternVi = safeClean(pat.patternVi || pat.vi || "", 120);
    if (!patternVi) continue;
    const patternEn = safeClean(pat.patternEn || pat.en || "", 120);
    const tokensVi = Array.isArray(pat.tokensVi)
      ? pat.tokensVi.map((t) => safeClean(t, 40)).filter(Boolean).slice(0, 8)
      : patternVi.split(/\s+/).filter(Boolean).slice(0, 8);
    const tokensEn = Array.isArray(pat.tokensEn)
      ? pat.tokensEn.map((t) => safeClean(t, 40)).filter(Boolean).slice(0, 8)
      : (patternEn ? patternEn.split(/\s+/).filter(Boolean).slice(0, 8) : []);
    sentencePatterns.push({
      patternVi,
      patternEn,
      tokensVi,
      tokensEn,
      intent: safeClean(pat.intent || "describe", 24) || "describe",
      difficulty: Math.min(3, Math.max(1, Math.trunc(Number(pat.difficulty) || 1))),
      selected: true,
    });
  }

  let lesson = null;
  if (rawDraft.lesson && typeof rawDraft.lesson === "object" && safeClean(rawDraft.lesson.titleVi || "", 90)) {
    lesson = {
      titleVi: safeClean(rawDraft.lesson.titleVi, 90),
      titleEn: safeClean(rawDraft.lesson.titleEn || "", 90),
      summaryVi: safeClean(rawDraft.lesson.summaryVi || "", 200),
      summaryEn: safeClean(rawDraft.lesson.summaryEn || "", 200),
      difficulty: Math.min(3, Math.max(1, Math.trunc(Number(rawDraft.lesson.difficulty) || 1))),
      estimatedMin: Math.min(15, Math.max(1, Math.trunc(Number(rawDraft.lesson.estimatedMin) || 3))),
      steps: Array.isArray(rawDraft.lesson.steps) ? rawDraft.lesson.steps.slice(0, 10) : [],
      selected: true,
    };
  }

  let scenario = null;
  if (rawDraft.scenario && typeof rawDraft.scenario === "object" && Array.isArray(rawDraft.scenario.nodes)) {
    scenario = {
      vi: safeClean(rawDraft.scenario.vi || `Tình huống: ${topic.vi}`, 120) || `Tình huống: ${topic.vi}`,
      en: safeClean(rawDraft.scenario.en || "", 120),
      difficulty: Math.min(3, Math.max(1, Math.trunc(Number(rawDraft.scenario.difficulty) || 1))),
      entryNodeId: safeClean(rawDraft.scenario.entryNodeId || "n1", 40) || "n1",
      nodes: rawDraft.scenario.nodes.slice(0, 100),
      selected: true,
    };
  }

  if (input.jobType === "topic_pack" && cards.length === 0 && !lesson && !scenario) {
    return null;
  }

  return { topic, cards, relations, phrases, sampleSentences, sentencePatterns, lesson, scenario };
}

export function makeContentStudioHandler(config, requestUpstream = fetch) {
  const rateWindow = new Map();
  const maxPerMinute = Number(config.rateLimitPerMinute) > 0 ? Number(config.rateLimitPerMinute) : 12;
  const nowFn = typeof config.now === "function" ? config.now : () => Date.now();
  // Prefer EVE_AI_ADVANCED_MODEL for structured Content Studio JSON generation, falling back cleanly to primary -> fallback -> secondary
  const resolvedAi = resolveAiConfig(config, { preferAdvanced: true });

  return async (request) => {
    if (request.method !== "POST") return jsonReply(405, { status: "method_not_allowed" });

    // 1. Strict JWT presence & structure validation (before any upstream AI call)
    const authorization = request.headers.get("Authorization") ?? "";
    const jwtMatch = JWT_RE.exec(authorization);
    if (!jwtMatch || authorization.length > 8192) {
      return jsonReply(401, { status: "unauthorized" });
    }
    const jwtPayload = decodeJwtPayload(jwtMatch[2]);
    if (!jwtPayload || typeof jwtPayload !== "object") {
      return jsonReply(401, { status: "invalid_token" });
    }
    if (typeof jwtPayload.exp === "number" && jwtPayload.exp * 1000 <= nowFn()) {
      return jsonReply(401, { status: "token_expired" });
    }

    if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
      return jsonReply(415, { status: "unsupported_media_type" });
    }

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return jsonReply(400, { status: "invalid_json" });
    }
    const input = validateInput(rawBody);
    if (!input) return jsonReply(400, { status: "invalid_request" });

    if (!config.url || !config.anonKey) return jsonReply(503, { status: "unconfigured", errorCode: "CLOUD_NOT_CONFIGURED" });
    try {
      // 2. Server-side Supabase Auth JWT verification
      const auth = await requestUpstream(`${config.url}/auth/v1/user`, {
        headers: { apikey: config.anonKey, Authorization: authorization },
        signal: AbortSignal.timeout(3000),
      });
      if (!auth.ok) {
        return jsonReply(auth.status === 401 || auth.status === 403 ? 401 : 503, { status: "unauthorized" });
      }
      const user = await auth.json();
      if (typeof user?.id !== "string" || !UUID_RE.test(user.id)) {
        return jsonReply(401, { status: "unauthorized" });
      }

      // Lightweight zero-LLM-cost health check for Cloud AI diagnostics
      if (input.action === "health") {
        const health = summarizeAiHealth(resolvedAi);
        return jsonReply(resolvedAi.ok ? 200 : 503, {
          status: resolvedAi.ok ? "ok" : "unconfigured",
          ...health,
        });
      }

      // 3. Account ownership / role / permission enforcement (before any upstream AI call)
      if (input.requestedOwnerId && input.requestedOwnerId !== user.id) {
        return jsonReply(403, { status: "forbidden" });
      }
      if (Array.isArray(config.allowedUserIds) && !config.allowedUserIds.includes(user.id)) {
        return jsonReply(403, { status: "forbidden" });
      }
      if (user?.app_metadata?.content_studio_blocked === true || user?.role === "anon") {
        return jsonReply(403, { status: "forbidden" });
      }
      if (typeof config.checkPermission === "function") {
        const permitted = await config.checkPermission(user, input);
        if (!permitted) return jsonReply(403, { status: "forbidden" });
      }

      // 4. Per-user sliding-window rate limit & quota guard (before any upstream AI call)
      const nowMs = nowFn();
      const recent = (rateWindow.get(user.id) || []).filter((ts) => nowMs - ts < 60_000);
      if (recent.length >= maxPerMinute) {
        return jsonReply(429, { status: "rate_limited", errorCode: "PROVIDER_RATE_LIMITED" }, { "Retry-After": "60" });
      }
      if (typeof config.checkQuota === "function") {
        const allowed = await config.checkQuota(user.id, input);
        if (!allowed) return jsonReply(429, { status: "quota_exceeded", errorCode: "PROVIDER_RATE_LIMITED" }, { "Retry-After": "60" });
      }
      recent.push(nowMs);
      rateWindow.set(user.id, recent);

      if (!resolvedAi.ok) {
        return jsonReply(503, { status: "unconfigured", errorCode: "PROVIDER_NOT_CONFIGURED" });
      }

      // 5. Upstream AI call via shared 7-secret config & deduplicated fallback chain
      const timeoutMs = Number(config.providerTimeoutMs) > 0 ? Number(config.providerTimeoutMs) : 16_000;
      const aiResult = await completeWithFallback({
        resolved: resolvedAi,
        prompt: buildPrompt(input),
        jsonMode: true,
        maxTokens: 2800,
        timeoutMs,
        maxAttempts: Math.min(3, resolvedAi.models.length),
        requestUpstream,
      });

      if (!aiResult.ok) {
        if (aiResult.status === 429 || aiResult.errorCode === "PROVIDER_RATE_LIMITED") {
          return jsonReply(429, { status: "rate_limited", errorCode: "PROVIDER_RATE_LIMITED" }, { "Retry-After": "60" });
        }
        if (aiResult.status === 504 || aiResult.errorCode === "PROVIDER_TIMEOUT") {
          return jsonReply(504, { status: "timeout", errorCode: "PROVIDER_TIMEOUT" });
        }
        if (aiResult.errorCode === "PROVIDER_AUTH_ERROR") {
          return jsonReply(502, { status: "provider_auth_error", errorCode: "PROVIDER_AUTH_ERROR" });
        }
        return jsonReply(503, { status: "unavailable", errorCode: aiResult.errorCode || "PROVIDER_UNAVAILABLE" });
      }

      const parsed = extractJsonText(aiResult.text);
      const draft = sanitizeDraft(parsed, input);
      if (!draft) return jsonReply(502, { status: "invalid_model_output", errorCode: "INVALID_MODEL_OUTPUT" });

      return jsonReply(200, {
        status: "ok",
        provider: aiResult.provider,
        model: aiResult.model,
        modelLabel: aiResult.modelLabel,
        draft,
      });
    } catch (err) {
      if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
        return jsonReply(504, { status: "timeout", errorCode: "PROVIDER_TIMEOUT" });
      }
      return jsonReply(503, { status: "unavailable", errorCode: "PROVIDER_UNAVAILABLE" });
    }
  };
}

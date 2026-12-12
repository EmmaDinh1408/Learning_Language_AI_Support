import assert from "node:assert/strict";
import test from "node:test";
import { makeHandler } from "./handler.mjs";

const config = {
  url: "https://mock-supabase.example.test", anonKey: "mock-anon", serviceKey: "mock-service",
  provider: "openai", openaiModel: "mock-model", openaiKey: "mock-openai",
};
const owner = "10000000-0000-4000-8000-000000000001";
const sample = { action: "demo", sample: "banana", locale: "vi" };
const request = (body, token = "Bearer signed.user.token") => new Request("http://127.0.0.1/adult-ai-demo",
  { method: "POST", headers: { Authorization: token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const json = (status, body) => Response.json(body, { status });

test("blocks untrusted payloads and checks JWT and quota before calling OpenAI", async () => {
  const events = [];
  const handler = makeHandler(config, async (url, init) => {
    events.push(url);
    if (url.endsWith("/auth/v1/user")) {
      assert.equal(init.headers.Authorization, "Bearer signed.user.token");
      return json(200, { id: owner, email: "sample@example.test", user_metadata: { child: "private" } });
    }
    if (url.endsWith("/eve_adult_demo_access")) {
      assert.equal(init.headers.Authorization, "Bearer mock-service");
      assert.deepEqual(JSON.parse(init.body), { account: owner, reserve: true });
      return json(200, "ok");
    }
    assert.equal(url, "https://api.openai.com/v1/responses");
    const payload = JSON.parse(init.body);
    assert.equal(payload.input, "Vỏ chuối chín màu gì?");
    assert.equal(payload.store, false);
    assert.equal(payload.max_output_tokens, 120);
    assert.ok(!init.body.includes("private") && !init.body.includes(owner));
    return json(200, { status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: "Vỏ chuối chín thường màu vàng." },
    ] }] });
  });
  assert.equal((await handler(request({ ...sample, history: [] }))).status, 400);
  assert.equal((await handler(request(sample, ""))).status, 401);
  assert.deepEqual(events, []);
  const answer = await handler(request(sample));
  assert.deepEqual(await answer.json(), { status: "ok", provider: "openai", text: "Vỏ chuối chín thường màu vàng." });
  assert.equal(events.length, 3);
});

test("handles authentication, grant, quota, probe and invalid model output", async () => {
  let auth = 401;
  let quota = "denied";
  let providerCalls = 0;
  let providerStatus = 200;
  const handler = makeHandler({ ...config, serviceKey: "sb_secret_mock" }, async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(auth, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) {
      assert.equal(init.headers.apikey, "sb_secret_mock");
      assert.equal(init.headers.Authorization, undefined);
      if (JSON.parse(init.body).reserve === false) assert.equal(quota, "ok");
      return json(200, quota);
    }
    providerCalls++;
    return json(providerStatus, { status: "completed", output: [] });
  });
  assert.equal((await handler(request(sample))).status, 401);
  auth = 200;
  assert.equal((await handler(request(sample))).status, 403);
  quota = "limit";
  assert.equal((await handler(request(sample))).status, 429);
  quota = "ok";
  assert.equal((await handler(request({ action: "health" }))).status, 200);
  assert.equal(providerCalls, 0);
  assert.equal((await handler(request(sample))).status, 502);
  providerStatus = 503;
  assert.equal((await handler(request(sample))).status, 503);
});

test("routes to a configured compatible model using fixed prompts", async () => {
  const settings = { ...config, provider: "qwen", baseUrl: "https://models.example.test/compatible-mode/v1/",
    apiKey: "mock-compatible", model: "tenant/qwen-demo" };
  let calls = 0;
  let finishReason = "stop";
  const upstream = async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    calls++;
    assert.equal(url, "https://models.example.test/compatible-mode/v1/chat/completions");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer mock-compatible");
    const payload = JSON.parse(init.body);
    assert.equal(payload.model, "tenant/qwen-demo");
    assert.equal(payload.max_tokens, 120);
    assert.deepEqual(payload.messages.map(({ role }) => role), ["system", "user"]);
    assert.equal(payload.messages[1].content, "Vỏ chuối chín màu gì?");
    return json(200, { choices: [{ finish_reason: finishReason, message: { content: "Vỏ chuối chín có màu vàng." } }] });
  };
  const handler = makeHandler(settings, upstream);
  assert.equal((await handler(request({ ...sample, model: "other-model" }))).status, 400);
  assert.equal((await makeHandler({ ...settings, apiKey: undefined }, upstream)(request(sample))).status, 503);
  assert.equal((await makeHandler({ ...settings, baseUrl: "http://models.example.test" }, upstream)(request(sample))).status, 503);
  assert.equal(calls, 0);
  assert.deepEqual(await (await handler(request(sample))).json(),
    { status: "ok", provider: "qwen", text: "Vỏ chuối chín có màu vàng." });
  finishReason = "length";
  assert.equal((await handler(request(sample))).status, 502);

});

test("Gemini routing verifies model identity, avoids retry on 404 and respects cooldown", async () => {
  const primary = "gemini-3.5-flash-lite";
  const fallback = "gemini-4-hydrogen";
  const requests = [], recorded = [];
  let upstreamStatus = 404;
  let returnedModel = fallback;
  let claim = true;
  const gemini = makeHandler({ ...config, provider: "gemini", apiKey: "gemini-test", model: primary,
    fallbackModel: fallback }, async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    if (url.endsWith("/eve_ai_claim")) return json(200, claim);
    if (url.endsWith("/eve_ai_reserve")) {
      assert.equal(JSON.parse(init.body).token_budget, 4096);
      return json(200, "ok");
    }
    if (url.endsWith("/eve_ai_record")) {
      recorded.push(JSON.parse(init.body));
      return json(200, null);
    }
    const model = new URL(url).pathname.split("/").at(-1).split(":")[0];
    requests.push(model);
    assert.equal(init.headers["x-goog-api-key"], "gemini-test");
    const generation = JSON.parse(init.body).generationConfig;
    assert.equal(generation.maxOutputTokens, 2048);
    assert.equal(generation.thinkingConfig.thinkingLevel, model === fallback ? "LOW" : "MINIMAL");
    if (model === primary) {
      if (upstreamStatus === 429) return new Response(null, { status: 429, headers: { "retry-after": "27" } });
      if (upstreamStatus === 0) throw new DOMException("Fixture timeout", "TimeoutError");
      return json(upstreamStatus, {});
    }
    return json(200, { modelVersion: returnedModel, candidates: [{ finishReason: "STOP",
      content: { parts: [{ thought: true, text: "not part of the answer" }, { text: "Màu vàng." }] } }] });
  });
  const first = await gemini(request(sample));
  assert.deepEqual(await first.json(), { status: "ok", provider: "gemini", text: "Màu vàng.",
    model: fallback, modelLabel: "Gemini 4 Hydrogen" });
  assert.deepEqual(requests, [primary, fallback]);
  upstreamStatus = 429;
  returnedModel = "unknown-source";
  assert.equal((await gemini(request(sample))).status, 502);
  assert.equal(recorded.find((row) => row.outcome === 429).wait_seconds, 27);
  returnedModel = fallback;
  for (const status of [503, 0]) {
    upstreamStatus = status;
    const recovered = await gemini(request(sample));
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).model, fallback);
  }
  claim = false;
  assert.equal((await gemini(request(sample))).status, 429);
  assert.deepEqual(requests, Array.from({ length: 4 }, () => [primary, fallback]).flat());
});

test("Gemini routing falls back from 3.5 Flash Lite to 3.1 Flash Lite with MINIMAL thinking", async () => {
  const primary = "gemini-3.5-flash-lite";
  const fallback = "gemini-3.1-flash-lite";
  const requests = [];
  const gemini = makeHandler({ ...config, provider: "gemini", apiKey: "gemini-test", model: primary,
    fallbackModel: fallback }, async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    if (url.endsWith("/eve_ai_claim")) return json(200, true);
    if (url.endsWith("/eve_ai_reserve")) return json(200, "ok");
    if (url.endsWith("/eve_ai_record")) return json(200, null);
    const model = new URL(url).pathname.split("/").at(-1).split(":")[0];
    const generation = JSON.parse(init.body).generationConfig;
    requests.push({ model, thinkingLevel: generation.thinkingConfig?.thinkingLevel });
    if (model === primary) return json(503, {});
    return json(200, { modelVersion: fallback, candidates: [{ finishReason: "STOP",
      content: { parts: [{ text: "Vỏ chuối chín màu vàng." }] } }] });
  });
  const response = await gemini(request(sample));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok", provider: "gemini", text: "Vỏ chuối chín màu vàng.",
    model: fallback, modelLabel: "Gemini 3.1 Flash Lite",
  });
  assert.deepEqual(requests, [
    { model: primary, thinkingLevel: "MINIMAL" },
    { model: fallback, thinkingLevel: "MINIMAL" },
  ]);
});

test("Gemini routing supports optional Gemma 4 26B secondary fallback, ignores invalid optionals, and caps at 3 attempts", async () => {
  const primary = "gemini-3.5-flash-lite";
  const fallback = "gemini-3.1-flash-lite";
  const secondary = "gemma-4-26b-a4b-it";
  const advanced = "gemini-4-hydrogen";
  const calls = [];
  const reserves = [];
  const gateway = makeHandler({
    ...config, provider: "gemini", apiKey: "gemini-test", model: primary,
    fallbackModel: fallback, secondaryFallbackModel: secondary, advancedModel: advanced,
  }, async (url, init) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    if (url.endsWith("/eve_ai_claim")) return json(200, true);
    if (url.endsWith("/eve_ai_reserve")) {
      reserves.push(JSON.parse(init.body));
      return json(200, "ok");
    }
    if (url.endsWith("/eve_ai_record")) return json(200, null);
    const model = new URL(url).pathname.split("/").at(-1).split(":")[0];
    const generation = JSON.parse(init.body).generationConfig;
    calls.push({ model, generation });
    if (model === primary || model === fallback) return json(503, {});
    return json(200, { modelVersion: secondary, candidates: [{ finishReason: "STOP",
      content: { parts: [{ text: "Vỏ chuối chín màu vàng." }] } }] });
  });
  const ok = await gateway(request(sample));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), {
    status: "ok", provider: "gemini", text: "Vỏ chuối chín màu vàng.",
    model: secondary, modelLabel: "Gemma 4 26B",
  });
  assert.deepEqual(reserves, [
    { model_id: primary, token_budget: 4096 },
    { model_id: fallback, token_budget: 4096 },
    { model_id: secondary, token_budget: 2048 },
  ]);
  assert.equal(calls[2].generation.maxOutputTokens, 512);
  assert.equal(calls[2].generation.thinkingConfig, undefined);

  // Invalid optional secrets are ignored cleanly while Flash Lite continues working, and >3 failing models stop at 3 attempts.
  const tolerant = makeHandler({
    ...config, provider: "gemini", apiKey: "gemini-test", model: primary,
    fallbackModel: fallback, secondaryFallbackModel: "Gemma 4 31B", advancedModel: undefined,
  }, async (url) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    if (url.endsWith("/eve_ai_claim")) return json(200, true);
    if (url.endsWith("/eve_ai_reserve")) return json(200, "ok");
    if (url.endsWith("/eve_ai_record")) return json(200, null);
    return json(200, { modelVersion: primary, candidates: [{ finishReason: "STOP",
      content: { parts: [{ text: "Vỏ chuối chín màu vàng." }] } }] });
  });
  assert.equal((await tolerant(request(sample))).status, 200);

  let cappedAttempts = 0;
  const allFailing = makeHandler({
    ...config, provider: "gemini", apiKey: "gemini-test", model: primary,
    fallbackModel: fallback, secondaryFallbackModel: secondary, advancedModel: advanced,
  }, async (url) => {
    if (url.endsWith("/auth/v1/user")) return json(200, { id: owner });
    if (url.endsWith("/eve_adult_demo_access")) return json(200, "ok");
    if (url.endsWith("/eve_ai_claim")) return json(200, true);
    if (url.endsWith("/eve_ai_reserve")) return json(200, "ok");
    if (url.endsWith("/eve_ai_record")) return json(200, null);
    cappedAttempts++;
    return json(503, {});
  });
  assert.equal((await allFailing(request(sample))).status, 503);
  assert.equal(cappedAttempts, 3);
});

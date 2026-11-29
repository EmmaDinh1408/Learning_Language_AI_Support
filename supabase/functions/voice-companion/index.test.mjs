import assert from "node:assert/strict";
import { after, test } from "node:test";

const previousDeno = globalThis.Deno;
const originalFetch = globalThis.fetch;
let handler;
globalThis.Deno = {
  serve: (callback) => { handler = callback; },
  env: { get: (name) => ({
    SUPABASE_URL: "https://project.test",
    SUPABASE_SERVICE_ROLE_KEY: "demo-role",
    GEMINI_API_KEY: "demo-key",
    EVE_GEMINI_MODEL: "gemini-synthetic",
  })[name] },
};
await import("./index.ts");
after(() => {
  globalThis.Deno = previousDeno;
  globalThis.fetch = originalFetch;
});

const message = {
  text: "Con muốn nước.",
  locale: "vi",
  history: [{ role: "user", content: "Con muốn sữa." }, { role: "assistant", content: "Sữa ấm nhé?" }],
  memories: ["khủng long"],
};
function request(body = message, token = "Bearer aaa.bbb.ccc") {
  return new Request("https://project.test/functions/v1/voice-companion", {
    method: "POST", headers: { authorization: token }, body: JSON.stringify(body),
  });
}

test("voice endpoint requires a token and rejects invalid message roles", async () => {
  globalThis.fetch = async () => assert.fail("Unexpected upstream request");
  assert.equal((await handler(request(message, ""))).status, 401);
  assert.equal((await handler(request({ ...message, history: [{ role: "system", content: "ignored" }] }))).status, 422);
});

test("voice endpoint verifies owner and sends only conversation text to the model", async () => {
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/user")) return Response.json({ id: "54c5a426-57d9-458c-af49-8e02b0dc897d" });
    if (url.includes("/rpc/")) return Response.json(true);
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.contents.map(({ role, parts }) => [role, parts[0].text]), [
      ["user", "Con muốn sữa."], ["model", "Sữa ấm nhé?"], ["user", "Con muốn nước."],
    ]);
    assert.ok(!JSON.stringify(body).includes("base64-audio"));
    return Response.json({ candidates: [{ content: { parts: [{ text: "Con chọn nước nhé." }] } }] });
  };
  const result = await handler(request({ ...message, audio: "base64-audio" }));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { text: "Con chọn nước nhé." });
});

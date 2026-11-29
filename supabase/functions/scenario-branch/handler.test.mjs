import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { branches, chooseBranch } from "./handler.ts";

const content = JSON.parse(readFileSync(new URL("../../../frontend/src/content.json", import.meta.url), "utf8"));
const choice = { scenarioId: "breakfast", turnId: "start", optionId: "milk", locale: "vi" };
const env = (name) => ({
  SUPABASE_URL: "https://project.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  GEMINI_API_KEY: "test-gemini",
  EVE_GEMINI_MODEL: "gemini-test",
})[name];
const request = (data = choice, auth = "Bearer part.part.part") => new Request("https://edge.example/scenario-branch", {
  method: "POST", body: JSON.stringify(data), headers: { Authorization: auth },
});

test("Edge allowlist matches the bundled scenario branches", () => {
  assert.deepEqual(branches, new Map(content.scenarios.flatMap(({ id, options }) =>
    options.map((option) => [`${id}/${option.id}`, option.branches.map((branch) => branch.id)]))));
});

test("missing user JWT and unchecked options never reach upstream services", async () => {
  const send = async () => { assert.fail("Unexpected upstream request"); };
  assert.equal((await chooseBranch(request(choice, ""), env, send)).status, 401);
  assert.equal((await chooseBranch(request({ ...choice, optionId: "unknown" }), env, send)).status, 422);
});

test("expired user JWT and rate-limit denial stop before Gemini", async () => {
  const deny = async () => Response.json({}, { status: 401 });
  assert.equal((await chooseBranch(request(), env, deny)).status, 401);
  const send = async (url) => {
    if (url.endsWith("/user")) return Response.json({ id: "18eee89b-db96-4ef3-8c0a-94ca40d9d52d" });
    assert.match(url, /\/rpc\//);
    return Response.json(false);
  };
  assert.equal((await chooseBranch(request(), env, send)).status, 429);
});

test("Gemini receives approved identifiers and its branch is checked again", async () => {
  const select = (branchId) => async (url, init) => {
    if (url.endsWith("/user")) return Response.json({ id: "18eee89b-db96-4ef3-8c0a-94ca40d9d52d" });
    if (url.includes("/rpc/")) return Response.json(true);
    const payload = JSON.parse(init.body);
    assert.deepEqual(JSON.parse(payload.contents[0].parts[0].text), { ...choice, allowedBranchIds: branches.get("breakfast/milk") });
    assert.equal(init.headers["x-goog-api-key"], "test-gemini");
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ branchId }) }] } }] });
  };
  const valid = await chooseBranch(request(), env, select("milk_confirm"));
  assert.equal(valid.status, 200);
  assert.deepEqual(await valid.json(), { branchId: "milk_confirm" });
  assert.equal((await chooseBranch(request(), env, select("water_followup"))).status, 422);
});

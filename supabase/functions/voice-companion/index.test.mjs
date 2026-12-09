import assert from "node:assert/strict";
import { test } from "node:test";

test("The old voice function refuses requests without reading or forwarding the body", async (t) => {
  const previousDeno = globalThis.Deno;
  let handler;
  globalThis.Deno = { serve: (callback) => { handler = callback; } };
  t.after(() => { globalThis.Deno = previousDeno; });
  await import("./index.ts");
  const fetch = t.mock.method(globalThis, "fetch");
  const request = new Request("https://example.test/voice-companion", { method: "POST", body: "synthetic" });
  const response = handler(request);
  assert.equal(response.status, 410);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(request.bodyUsed, false);
  assert.equal(fetch.mock.callCount(), 0);
});

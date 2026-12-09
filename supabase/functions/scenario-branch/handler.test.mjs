import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseBranch } from "./handler.ts";

test("The old scenario function refuses requests without an upstream fetch", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch");
  const response = chooseBranch();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(fetch.mock.callCount(), 0);
});

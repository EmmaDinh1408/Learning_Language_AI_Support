import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

const { RealtimeClient } = createRequire(new URL("../frontend/package.json", import.meta.url))("@supabase/realtime-js");
const { values } = parseArgs({ options: {
  "demo-ref": { type: "string" }, synthetic: { type: "boolean" }, "object-jpeg": { type: "string" },
} });
const project = values["demo-ref"];
const key = process.env.EVE_SUPABASE_PUBLISHABLE_KEY;
const ownerId = process.env.EVE_PILOT_OWNER_ID;
const otherId = process.env.EVE_PILOT_OTHER_ID;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
if (!values.synthetic || !/^[a-z0-9]{20}$/.test(project ?? "") || !values["object-jpeg"]
    || !key || !uuid.test(ownerId ?? "") || !uuid.test(otherId ?? "") || ownerId === otherId) {
  throw new Error("Use --synthetic --demo-ref <ref> --object-jpeg <object-photo> and the two dedicated demo accounts.");
}
const root = `https://${project}.supabase.co`;
if (process.env.EVE_SUPABASE_URL?.replace(/\/$/, "") !== root) throw new Error("The demo project URL must match --demo-ref.");
const jpeg = await readFile(values["object-jpeg"]);
assert.ok(jpeg.length <= 200_000 && jpeg.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  && jpeg.subarray(-2).equals(Buffer.from([255, 217])), "Use a small JPEG of a test object.");
const bucket = "eve-card-photos";
const photoPath = `${ownerId}/${createHash("sha256").update(jpeg).digest("hex")}.jpg`;
const object = `/storage/v1/object/${bucket}/${photoPath}`;
const table = (name, query = "") => "/rest/v1/" + name + (query ? "?" + query : "");
const workspace = table("eve_device_workspace");
const events = table("eve_device_events");
const marks = table("eve_device_marks");

async function call(path, token, { method = "GET", body, jpegBody = false, prefer, allowed = [200] } = {}) {
  const response = await fetch(root + path, {
    method, redirect: "error", signal: AbortSignal.timeout(12_000),
    headers: { apikey: key, ...(token ? { Authorization: "Bearer " + token } : {}),
      "Content-Type": jpegBody ? "image/jpeg" : "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: jpegBody ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(allowed.includes(response.status), `${method} ${path.split("?")[0]} returned ${response.status}`);
  if (!response.ok || response.status === 204 || method === "HEAD") return null;
  return response.headers.get("content-type")?.includes("image/jpeg")
    ? Buffer.from(await response.arrayBuffer()) : response.json();
}

async function login(group, id) {
  const email = process.env[`EVE_PILOT_${group}_EMAIL`];
  const password = process.env[`EVE_PILOT_${group}_PASSWORD`];
  assert.ok(email && password, "Both demo account credentials are required.");
  const session = await call("/auth/v1/token?grant_type=password", null, { method: "POST", body: { email, password } });
  assert.equal(session.user.id, id, "Unexpected demo account ID.");
  return session.access_token;
}

const writer = await login("OWNER", ownerId);
const observer = await login("OWNER", ownerId);
const other = await login("OTHER", otherId);
const filter = `owner_id=eq.${ownerId}`;
assert.deepEqual(await call(table("eve_pilot_accounts", "select=enabled"), writer), [{ enabled: true }]);
for (const name of ["eve_device_workspace", "eve_device_events", "eve_device_marks"]) {
  assert.deepEqual(await call(table(name, "limit=1"), writer), [], "Pilot fixture account must have an empty workspace.");
}
const now = new Date();
const day = now.toISOString().slice(0, 10);
const stamp = now.toISOString();
const eventId = randomUUID();
const markId = "pilot-" + randomUUID();
const markKey = `item_id=eq.${markId}&local_day=eq.${day}`;
const eventKey = `id=eq.${eventId}`;
const baseRest = `wss://${project}.supabase.co/realtime/v1`;
const client = new RealtimeClient(baseRest, { params: { apikey: key }, accessToken: async () => observer });
const topic = client.channel("eve-pilot-check-" + randomUUID());
let seen = 0;
let elapsedSinceWrite = null;
let started = 0;
let wroteWorkspace = false;
let wroteEvent = false;
let wroteMark = false;
try {
  await new Promise((resolve, reject) => {
    const signal = (payload) => {
      if (payload.new?.owner_id === ownerId && Number.isFinite(Number(payload.new.revision))) {
        seen++;
        if (started && elapsedSinceWrite === null) elapsedSinceWrite = Math.round(performance.now() - started);
      }
    };
    for (const event of ["INSERT", "UPDATE"]) {
      topic.on("postgres_changes", { event, schema: "public", table: "eve_pilot_revisions", filter }, signal);
    }
    topic.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") reject(new Error(status));
    }, 10_000);
  });
  await call(object, writer, { method: "POST", body: jpeg, jpegBody: true, allowed: [200, 201, 409, 400] });
  assert.deepEqual(await call(object, writer), jpeg);
  await call(object, other, { allowed: [400, 401, 403, 404] });
  await call(object, null, { allowed: [400, 401, 403, 404] });

  const signed = await call(`/storage/v1/object/sign/${bucket}`, observer, {
    method: "POST", body: { paths: [photoPath], expiresIn: 180 },
  });
  assert.ok(signed[0]?.signedURL?.startsWith(`/object/sign/${bucket}/${photoPath}?`));
  const denied = await call(`/storage/v1/object/sign/${bucket}`, other, {
    method: "POST", body: { paths: [photoPath], expiresIn: 180 }, allowed: [200, 400, 401, 403, 404],
  });
  assert.equal(Boolean(denied?.[0]?.signedURL), false);
  assert.deepEqual(await call("/storage/v1" + signed[0].signedURL, null), jpeg);

  started = performance.now();
  await call(workspace, writer, { method: "POST", allowed: [201], prefer: "return=representation",
    body: { child_name: "Synthetic EVE 3.9", cards: [{ id: "pilot-object", photoPath, vi: "Đồ vật" }], updated_at: stamp } });
  wroteWorkspace = true;
  await call(marks, writer, { method: "POST", allowed: [201], prefer: "return=representation",
    body: { item_id: markId, local_day: day, done: true, updated_at: stamp } });
  wroteMark = true;
  await call(events, writer, { method: "POST", allowed: [201], prefer: "return=representation",
    body: { id: eventId, kind: "aac", local_day: day, created_at: Math.floor(now.getTime() / 1000) } });
  wroteEvent = true;
  const deadline = performance.now() + 12_000;
  while (seen < 3 && performance.now() < deadline) await new Promise((done) => setTimeout(done, 100));
  assert.ok(seen >= 3, "Missing Realtime invalidation for workspace, marks, or usage.");

  // A fresh session only now reconnects and reloads through REST.
  const reconnect = await login("OWNER", ownerId);
  const [row] = await call(table("eve_device_workspace", "select=cards&" + filter), reconnect);
  assert.deepEqual(row.cards, [{ id: "pilot-object", photoPath, vi: "Đồ vật" }]);
  assert.equal((await call(table("eve_device_marks", markKey), reconnect))[0].done, true);
  assert.equal((await call(table("eve_device_events", eventKey), reconnect))[0].kind, "aac");
  assert.deepEqual(await call(table("eve_device_workspace", filter), other), []);
  assert.deepEqual(await call(table("eve_pilot_revisions", filter), other), []);
  console.log(JSON.stringify({ first_realtime_ms: elapsedSinceWrite, signals: seen, storage: "pass",
    third_session_after_disconnect: "pass", cross_owner_and_anonymous: "pass" }));
} finally {
  await client.removeChannel(topic);
  client.disconnect();
  if (wroteEvent) await call(events + "?" + eventKey, writer, { method: "DELETE", allowed: [204] });
  if (wroteMark) await call(marks + "?" + markKey, writer, { method: "DELETE", allowed: [204] });
  if (wroteWorkspace) await call(workspace + "?updated_at=eq." + encodeURIComponent(stamp), writer,
    { method: "DELETE", allowed: [204] });
}

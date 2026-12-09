import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { chrome: { type: "string" } } });
assert.ok(values.chrome, "Pass --chrome <path-to-Chrome> after building frontend.");
const root = await realpath("frontend/dist");
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, "eve-pwa-qa-"));
const requests = [];
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".jpg": "image/jpeg", ".wav": "audio/wav", ".json": "application/json" };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  requests.push(path);
  const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!file.startsWith(root + sep) || !mime[extname(file)]) { response.writeHead(404).end(); return; }
  try {
    const content = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[extname(file)] }).end(content);
  }
  catch { response.writeHead(404).end(); }
});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(probe, label) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const result = await probe();
    if (result) return result;
    await wait(200);
  }
  throw new Error("Timeout waiting for " + label);
}
let chrome;
let socket;
try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}/?mode=pwa`;
  chrome = spawn(values.chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--remote-debugging-port=0", "--user-data-dir=" + profile, url],
    { stdio: "ignore", windowsHide: true });
  chrome.on("error", () => undefined);
  const port = await until(async () => {
    return (await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "")).split(/\r?\n/)[0];
  }, "Chrome debugger");
  const page = await until(async () => {
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return tabs.find((tab) => tab.type === "page" && tab.url === url);
  }, "PWA tab");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  let serial = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const reply = JSON.parse(data);
    pending.get(reply.id)?.(reply);
  });
  const send = (method, params = {}) => new Promise((done, fail) => {
    const id = ++serial;
    const timer = setTimeout(() => { pending.delete(id); fail(new Error(method + " timed out")); }, 10_000);
    pending.set(id, (reply) => {
      clearTimeout(timer);
      pending.delete(id);
      if (reply.error || reply.result?.exceptionDetails) fail(new Error(JSON.stringify(reply.error ?? reply.result.exceptionDetails)));
      else done(reply.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression, userGesture = false) => (await send("Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true, userGesture })).result.value;
  await until(() => evaluate("Boolean(navigator.serviceWorker?.controller && document.querySelector('.v2-card-grid button'))"), "activated offline app");
  const keys = await evaluate("(async () => { const cache = await caches.open((await caches.keys())[0]); return (await cache.keys()).map(r => new URL(r.url).pathname); })()");
  for (const path of ["/index.html", "/voice/vi.wav", "/voice/en.wav", "/voice/clips.json"]) assert.ok(keys.includes(path));
  assert.ok(keys.every((path) => !path.startsWith("/api/")));
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send("Page.reload");
  await until(async () => {
    try { return await evaluate("navigator.onLine === false && Boolean(document.querySelector('.v2-card-grid button'))"); }
    catch { return false; }
  }, "offline reload and AAC board");
  const offline = await evaluate(`(async () => {
    const card = document.querySelector('.v2-card-grid button');
    card.click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const audio = await fetch('/voice/vi.wav').then(r => r.arrayBuffer());
    const noApi = await fetch('/api/health').then(() => false, () => true);
    return { sentence: document.querySelectorAll('.v2-sentence-words span').length, audio: audio.byteLength, apiUnavailable: noApi };
  })()`, true);
  assert.equal(offline.sentence, 1);
  assert.ok(offline.audio > 1000 && offline.apiUnavailable);
  assert.ok(requests.every((path) => !path.startsWith("/api/")));
  console.log(JSON.stringify({ offline_board: "pass", selected_cards: offline.sentence, cached_voice_bytes: offline.audio,
    authenticated_api_cached: false, static_assets: keys.length }));
} finally {
  socket?.close();
  if (chrome?.pid && chrome.exitCode === null) {
    const exited = new Promise((done) => chrome.once("exit", done));
    chrome.kill();
    await exited;
  }
  server.close();
  const target = await realpath(profile).catch(() => "");
  if (dirname(target) === temp && basename(target).startsWith("eve-pwa-qa-")) {
    await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 }).catch(() => undefined);
  }
}

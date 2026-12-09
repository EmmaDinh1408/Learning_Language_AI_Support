import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, readdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { chrome: { type: "string" }, dist: { type: "string", default: "frontend/dist" } } });
if (!values.chrome) throw new Error("Pass --chrome with the location of Chrome or Chromium.");
const dist = resolve(values.dist);
const chunk = (await readdir(join(dist, "assets"))).find((name) => /^cardVision-.*\.js$/.test(name));
assert(chunk, "Build the frontend before running this benchmark.");
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, "eve-card-benchmark-"));
let complete;
const result = new Promise((done) => { complete = done; });
const types = { ".json": "application/json", ".js": "text/javascript", ".jpg": "image/jpeg" };

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname === "/result" && request.method === "POST") {
    let body = "";
    for await (const part of request) body += part;
    complete(JSON.parse(body));
    response.end();
    return;
  }
  if (url.pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`<div id="root"></div><script type="module">(${benchmark.toString()})(${JSON.stringify("/assets/" + chunk)})</script>`);
    return;
  }
  const path = resolve(dist, "." + url.pathname);
  if (!path.startsWith(dist + sep)) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(path);
    response.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" });
    response.end(body);
  } catch { response.writeHead(404).end(); }
});

let timeout;
let chrome;
try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  chrome = spawn(values.chrome, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--enable-precise-memory-info",
    "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--user-data-dir=" + profile, "http://127.0.0.1:" + server.address().port,
  ], { windowsHide: true, stdio: "ignore" });
  const failure = new Promise((_, reject) => {
    chrome.on("error", reject);
    chrome.once("exit", (code) => reject(new Error(`Chrome exited with code ${code}`)));
    timeout = setTimeout(() => reject(new Error("The browser benchmark timed out.")), 480_000);
  });
  const metrics = await Promise.race([result, failure]);
  if (metrics.error) throw new Error(metrics.error);
  console.log(JSON.stringify(metrics, null, 2));
} finally {
  clearTimeout(timeout);
  if (chrome?.pid && chrome.exitCode === null) {
    const closed = new Promise((done) => chrome.once("exit", done));
    chrome.kill();
    await closed;
  }
  server.close();
  const target = await realpath(profile).catch(() => "");
  if (dirname(target) === temp && basename(target).startsWith("eve-card-benchmark-")) {
    await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => undefined);
  }
}

async function benchmark(module) {
  const labeled = [
    ["banana", "Banana"], ["apple", "Apple"], ["bread", "Bread"],
    ...["happy", "sad", "I", "school", "sleep", "wash", "walk", "mom", "bathroom"].map((id) => [id, null]),
  ];
  const samples = ["original", "low_light", "crop", "blur"].flatMap((variant) =>
    labeled.map(([id, expected]) => ({ id, expected, variant })));
  try {
    const { suggestCardLabel } = await import(module);
    const results = [];
    let peak = performance.memory?.usedJSHeapSize ?? 0;
    for (const { id, expected, variant } of samples) {
      const image = new Image();
      image.src = "/cards/" + id + ".jpg";
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 384;
      const context = canvas.getContext("2d");
      if (variant === "low_light") context.filter = "brightness(0.68) contrast(1.15)";
      if (variant === "blur") context.filter = "blur(3px)";
      if (variant === "crop") {
        context.drawImage(image, image.naturalWidth * 0.12, image.naturalHeight * 0.12,
          image.naturalWidth * 0.76, image.naturalHeight * 0.76, 0, 0, 384, 384);
      } else {
        context.drawImage(image, 0, 0, 384, 384);
      }
      const input = canvas.toDataURL("image/jpeg", 0.8);
      const started = performance.now();
      const output = (await suggestCardLabel(input))?.en ?? null;
      const milliseconds = performance.now() - started;
      peak = Math.max(peak, performance.memory?.usedJSHeapSize ?? 0);
      results.push({ id, variant, expected, output, ms: Math.round(milliseconds) });
    }
    const inScope = results.filter(({ expected }) => expected !== null);
    const outOfScope = results.filter(({ expected }) => expected === null);
    const warm = results.slice(1).map(({ ms }) => ms).sort((a, b) => a - b);
    await fetch("/result", { method: "POST", body: JSON.stringify({
      in_scope_correct: inScope.filter(({ expected, output }) => expected === output).length,
      in_scope_total: inScope.length,
      in_scope_rejected: inScope.filter(({ output }) => output === null).length,
      in_scope_wrong_label: inScope.filter(({ expected, output }) => output !== null && output !== expected).length,
      out_of_scope_rejected: outOfScope.filter(({ output }) => output === null).length,
      out_of_scope_total: outOfScope.length,
      unique_source_images: labeled.length,
      cold_ms: results[0].ms, warm_median_ms: warm[Math.floor(warm.length / 2)],
      warm_p95_ms: warm[Math.ceil(warm.length * 0.95) - 1],
      max_sampled_js_heap_mib: peak ? Math.round(peak / 1024 ** 2) : null,
      results,
    }) });
  } catch (error) {
    await fetch("/result", { method: "POST", body: JSON.stringify({ error: error.message }) });
  }
}

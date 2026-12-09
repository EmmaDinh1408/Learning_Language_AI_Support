import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { createServer as createVite } from "../../frontend/node_modules/vite/dist/node/index.js";

const { values } = parseArgs({ options: { chrome: { type: "string" } } });
if (!values.chrome) throw new Error("Pass --chrome with the Chrome or Chromium executable.");
const manifestFile = new URL("./photos_manifest.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
const hash = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");
const headBytes = await readFile(new URL("./head.json", import.meta.url));
const head = JSON.parse(headBytes);
for (const [file, digest] of Object.entries(head.backbone)) {
  if (hash(await readFile(join("frontend/public/vision", file))) !== digest) throw new Error("Backbone differs: " + file);
}
const directory = "backend/models/eve-vision-photos";
await mkdir(directory, { recursive: true });
const images = new Map();
const provenance = [];
for (const row of manifest) {
  if (!/^[a-z0-9-]+$/.test(row.id) || !/^[A-Za-z0-9_.-]+\.jpg$/.test(row.file) || images.has(row.id)
      || (row.label !== null && !head.labels.some(({ id }) => id === row.label))) throw new Error("Invalid photo record.");
  const path = join(directory, row.id + ".jpg");
  const digest = hash(row.file, "md5");
  const source = "https://commons.wikimedia.org/wiki/File:" + row.file;
  const asset = `https://upload.wikimedia.org/wikipedia/commons/${digest[0]}/${digest.slice(0, 2)}/${row.file}`;
  let photo;
  try { photo = await readFile(path); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    const response = await fetch(asset, { signal: AbortSignal.timeout(30_000),
      headers: { "User-Agent": "EVE-Vision-Research/3.8 (small licensed photo benchmark)" } });
    if (!response.ok) throw new Error(asset + " HTTP " + response.status);
    photo = Buffer.from(await response.arrayBuffer());
  }
  if (photo.length > 10_000_000 || photo[0] !== 0xff || photo[1] !== 0xd8) throw new Error("Invalid JPEG: " + row.id);
  const sha256 = hash(photo);
  if (!row.sha256 || row.sha256 !== sha256) throw new Error("Pin or verify the license and checksum for " + row.id + ": " + sha256);
  await writeFile(path, photo);
  images.set(row.id, photo);
  provenance.push({ ...row, source });
}
if (new Set(provenance.map(({ sha256 }) => sha256)).size !== provenance.length) throw new Error("Duplicate photo bytes.");

const vite = await createVite({ root: "frontend", configFile: false, server: { middlewareMode: true, hmr: false } });
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, "eve-photo-benchmark-"));
let finish;
let fail;
const result = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
const http = createServer(async (request, response) => {
  if (request.url === "/") {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end('<!doctype html><script type="module" src="/__photos/runner.js"></script>');
  } else if (request.url === "/__photos/runner.js") {
    response.setHeader("Content-Type", "text/javascript; charset=utf-8");
    response.end(`(${measure.toString()})(${JSON.stringify(provenance)},${JSON.stringify(head)})`);
  } else if (request.url?.startsWith("/__photos/image/")) {
    const photo = images.get(request.url.slice("/__photos/image/".length));
    response.writeHead(photo ? 200 : 404, { "Content-Type": "image/jpeg" }).end(photo);
  } else if (request.url === "/__photos/result" && request.method === "POST") {
    try {
      let body = "";
      for await (const part of request) body += part;
      finish(JSON.parse(body));
    } catch (error) { fail(error); }
    response.end();
  } else {
    vite.middlewares(request, response, () => response.writeHead(404).end());
  }
});
let chrome;
let timer;
try {
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  chrome = spawn(values.chrome, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--user-data-dir=" + profile,
    "http://127.0.0.1:" + http.address().port,
  ], { windowsHide: true, stdio: "ignore" });
  chrome.once("error", fail);
  chrome.once("exit", (code) => fail(new Error("Chrome exited: " + code)));
  timer = setTimeout(() => fail(new Error("Photo benchmark timed out.")), 240_000);
  const metrics = await result;
  if (metrics.error) throw new Error(metrics.error);
  const report = { manifest_sha256: hash(await readFile(manifestFile)), head_sha256: hash(headBytes), ...metrics };
  const json = JSON.stringify(report, null, 2);
  await writeFile(new URL("./photos_metrics.json", import.meta.url), json + "\n");
  console.log(json);
} finally {
  clearTimeout(timer);
  if (chrome?.pid && chrome.exitCode === null) {
    const closed = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill();
    await closed;
  }
  http.close();
  await vite.close();
  const target = await realpath(profile).catch(() => "");
  if (dirname(target) === temp && basename(target).startsWith("eve-photo-benchmark-")) {
    await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 }).catch(() => undefined);
  }
}

async function measure(rows, head) {
  const send = (data) => fetch("/__photos/result", { method: "POST", body: JSON.stringify(data) });
  try {
    const { cardImageModel, suggestCardLabel } = await import("/src/cardVision.ts");
    const model = await cardImageModel();
    const results = [];
    for (const { id, label } of rows) {
      const image = new Image();
      image.src = "/__photos/image/" + id;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 224;
      const context = canvas.getContext("2d");
      const scale = 200 / Math.max(image.naturalWidth, image.naturalHeight);
      const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 224, 224);
      context.drawImage(image, (224 - width) / 2, (224 - height) / 2, width, height);
      const before = performance.now();
      const current = await suggestCardLabel(canvas.toDataURL("image/png"));
      const baseline_ms = Math.round(performance.now() - before);
      const start = performance.now();
      const tensor = model.infer(canvas, true);
      let vector;
      try { vector = Array.from(await tensor.data()); }
      finally { tensor.dispose(); }
      const norm = Math.hypot(...vector);
      if (!norm || vector.length !== head.weights[0].length) throw new Error("Unexpected embedding for " + id);
      const logits = head.weights.map((row, i) =>
        vector.reduce((sum, value, j) => sum + value * row[j] / norm, head.bias[i]));
      const scores = logits.map((value) => Math.exp(value - Math.max(...logits)));
      const top = Math.max(...scores);
      const probability = top / scores.reduce((sum, value) => sum + value, 0);
      const output = probability >= head.threshold ? head.labels[scores.indexOf(top)].id : null;
      results.push({ id, expected: label, baseline: current?.en?.toLowerCase() ?? null, candidate: output,
        candidate_probability: Number(probability.toFixed(5)), baseline_ms, candidate_ms: Math.round(performance.now() - start) });
    }
    const known = results.filter((row) => row.expected !== null);
    const unknown = results.filter((row) => row.expected === null);
    const summarize = (engine) => ({
      correct: known.filter((row) => row.expected === row[engine]).length, in_scope: known.length,
      rejected: unknown.filter((row) => row[engine] === null).length, outside_scope: unknown.length,
    });
    await send({ threshold: head.threshold, baseline: summarize("baseline"), candidate: summarize("candidate"), results });
  } catch (error) { await send({ error: error.stack ?? String(error) }); }
}

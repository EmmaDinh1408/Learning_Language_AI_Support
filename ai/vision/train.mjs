import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createServer as createVite } from "../../frontend/node_modules/vite/dist/node/index.js";

const { values } = parseArgs({ options: { chrome: { type: "string" } } });
if (!values.chrome) throw new Error("Pass --chrome with the Chrome or Chromium executable.");
const data = resolve("backend/models/eve-vision-3.7");
const manifest = JSON.parse(await readFile(join(data, "manifest.json"), "utf8"));
const labels = JSON.parse(await readFile("ai/vision/labels.json", "utf8"));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const images = new Map();
for (const { file, sha256 } of manifest) {
  if (!/^(train|validation|test)-[a-z]+\.svg$/.test(file)) throw new Error("Invalid dataset path.");
  const bytes = await readFile(join(data, file));
  if (sha(bytes) !== sha256) throw new Error("Dataset checksum mismatch: " + file);
  images.set(file, bytes);
}
if (new Set(manifest.map(({ sha256 }) => sha256)).size !== manifest.length) throw new Error("Duplicate source images.");
const modelFiles = await readFile("frontend/public/vision/model.json", "utf8");
const backbone = { "model.json": sha(modelFiles) };
for (const { paths } of JSON.parse(modelFiles).weightsManifest) {
  for (const path of paths) backbone[path] = sha(await readFile(join("frontend/public/vision", path)));
}
const vite = await createVite({ root: "frontend", configFile: false, server: { middlewareMode: true, hmr: false } });
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, "eve-vision-training-"));
let complete;
const done = new Promise((resolve) => { complete = resolve; });
const server = createServer(async (request, response) => {
  if (request.url === "/") {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end('<!doctype html><script type="module" src="/__research/runner.js"></script>');
  } else if (request.url === "/__research/runner.js") {
    response.setHeader("Content-Type", "text/javascript; charset=utf-8");
    response.end(`(${run.toString()})(${JSON.stringify(manifest)}, ${JSON.stringify(labels)})`);
  } else if (request.url?.startsWith("/__research/image/")) {
    const content = images.get(request.url.slice("/__research/image/".length));
    response.statusCode = content ? 200 : 404;
    response.setHeader("Content-Type", "image/svg+xml");
    response.end(content);
  } else if (request.url === "/__research/result" && request.method === "POST") {
    let payload = "";
    for await (const part of request) {
      payload += part;
      if (payload.length > 2_000_000) { response.writeHead(413).end(); return; }
    }
    response.end();
    complete(JSON.parse(payload));
  } else {
    vite.middlewares(request, response, () => response.writeHead(404).end());
  }
});
let chrome;
let timer;
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  chrome = spawn(values.chrome, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--user-data-dir=" + profile,
    "http://127.0.0.1:" + server.address().port,
  ], { windowsHide: true, stdio: "ignore" });
  const failure = new Promise((_, reject) => {
    chrome.once("error", reject);
    chrome.once("exit", (code) => reject(new Error("Chrome exited: " + code)));
    timer = setTimeout(() => reject(new Error("Training timed out.")), 720_000);
  });
  const result = await Promise.race([done, failure]);
  if (result.error) throw new Error(result.error);
  const { head, metrics } = result;
  const exported = JSON.stringify({ version: "3.7-pilot", backbone, ...head }) + "\n";
  await writeFile("ai/vision/head.json", exported);
  const report = { ...metrics, manifest_sha256: sha(await readFile("ai/vision/dataset_manifest.csv")),
    head_sha256: sha(exported), backbone };
  await writeFile("ai/vision/metrics.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ ...report, test_rows: undefined }, null, 2));
} finally {
  clearTimeout(timer);
  if (chrome?.pid && chrome.exitCode === null) {
    const closed = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill();
    await closed;
  }
  server.close();
  await vite.close();
  const target = await realpath(profile).catch(() => "");
  if (dirname(target) === temp && basename(target).startsWith("eve-vision-training-")) {
    await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
  }
}

async function run(manifest, labels) {
  const finish = (data) => fetch("/__research/result", { method: "POST", body: JSON.stringify(data) });
  try {
    const { cardImageModel, suggestCardLabel } = await import("/src/cardVision.ts");
    const network = await cardImageModel();
    const ids = labels.map(({ id }) => id);
    const byEnglish = new Map(labels.map(({ id, en }) => [en.toLowerCase(), id]));
    byEnglish.set("water bottle", "water");
    const features = [];
    const start = performance.now();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 224;
    const ctx = canvas.getContext("2d");
    for (const row of manifest) {
      const image = new Image();
      image.src = "/__research/image/" + row.file;
      await image.decode();
      const views = row.split === "train" ? [0, 1] : [0];
      for (const variant of views) {
        ctx.fillStyle = variant ? "#dce7ef" : "#ffffff";
        ctx.fillRect(0, 0, 224, 224);
        const margin = variant ? 28 : 12;
        ctx.drawImage(image, margin, margin, 224 - 2 * margin, 224 - 2 * margin);
        const vector = network.infer(canvas, true);
        const x = Array.from(await vector.data());
        vector.dispose();
        const length = Math.hypot(...x);
        if (!length) throw new Error("Empty embedding: " + row.file);
        const baseline = row.split === "test" ? await suggestCardLabel(canvas.toDataURL("image/png")) : null;
        features.push({ ...row, x: x.map((value) => value / length), baseline: baseline?.en ?? null });
      }
    }
    const train = features.filter(({ split }) => split === "train");
    const validation = features.filter(({ split }) => split === "validation");
    const test = features.filter(({ split }) => split === "test");
    const weights = ids.map(() => new Float64Array(train[0].x.length));
    const bias = new Float64Array(ids.length);
    const softmax = (x) => {
      const logits = weights.map((weight, i) => x.reduce((sum, value, j) => sum + value * weight[j], bias[i]));
      const maximum = Math.max(...logits);
      const exps = logits.map((value) => Math.exp(value - maximum));
      const sum = exps.reduce((left, right) => left + right, 0);
      return exps.map((value) => value / sum);
    };
    for (let epoch = 0; epoch < 80; epoch++) {
      for (const { x, label } of train) {
        const probabilities = softmax(x);
        for (const [index, weight] of weights.entries()) {
          const influence = 0.6 * (Number(ids[index] === label) - probabilities[index]);
          bias[index] += influence;
          for (let j = 0; j < x.length; j++) weight[j] += influence * x[j];
        }
      }
    }
    const score = (row) => {
      const probabilities = softmax(row.x);
      const probability = Math.max(...probabilities);
      return { file: row.file, label: row.label, baseline: row.baseline,
        candidate: ids[probabilities.indexOf(probability)], probability };
    };
    const summarize = (rows) => ({
      known_correct: rows.filter(({ label, output }) => label !== null && output === label).length,
      known: rows.filter(({ label }) => label !== null).length,
      unknown_rejected: rows.filter(({ label, output }) => label === null && output === null).length,
      unknown: rows.filter(({ label }) => label === null).length,
    });
    const flagged = (rows, threshold) => rows.map((row) => ({
      ...row, output: row.probability >= threshold ? row.candidate : null,
    }));
    const calibration = validation.map(score);
    let threshold = 1;
    let best = -1;
    for (const candidate of [1, ...calibration.map(({ probability }) => probability).sort((a, b) => b - a)]) {
      const outcome = summarize(flagged(calibration, candidate));
      const balanced = outcome.known_correct / outcome.known + outcome.unknown_rejected / outcome.unknown;
      if (balanced > best) { threshold = candidate; best = balanced; }
    }
    const results = flagged(test.map(score), threshold);
    await finish({
      head: { labels, input: "l2-normalized MobileNet V2 embedding", threshold,
        weights: weights.map((row) => Array.from(row, (value) => Number(value.toFixed(9)))),
        bias: Array.from(bias) },
      metrics: { training_views: train.length, training_sources: train.length / 2,
        validation: summarize(flagged(calibration, threshold)), test: summarize(results),
        baseline: summarize(results.map((item) => ({
          ...item, output: item.baseline === null ? null : byEnglish.get(item.baseline.toLowerCase()) ?? "other",
        }))),
        total_ms: Math.round(performance.now() - start), threshold,
        test_rows: results.map((row) => ({ ...row, probability: Number(row.probability.toFixed(6)) })),
      },
    });
  } catch (error) { await finish({ error: error.stack ?? error.message }); }
}

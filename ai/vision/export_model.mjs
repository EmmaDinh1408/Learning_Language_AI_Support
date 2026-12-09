import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const tf = require("@tensorflow/tfjs-core");
require("@tensorflow/tfjs-backend-cpu");
await tf.setBackend("cpu");
await tf.ready();

const head = JSON.parse(await readFile("ai/vision/head.json", "utf8"));
const width = head.weights[0].length;
const classes = head.labels.length;
assert.equal(head.weights.length, classes);
assert.equal(head.bias.length, classes);
assert(head.weights.every((row) => row.length === width && row.every(Number.isFinite)));
assert(head.bias.every(Number.isFinite));
const specs = [
  { name: "classifier/kernel", shape: [width, classes], dtype: "float32" },
  { name: "classifier/bias", shape: [classes], dtype: "float32" },
];
const kernel = tf.tensor2d(Array.from({ length: width }, (_, i) => head.weights.map((row) => row[i])));
const bias = tf.tensor1d(head.bias);
try {
  const { data } = await tf.io.encodeWeights({ "classifier/kernel": kernel, "classifier/bias": bias });
  const decoded = tf.io.decodeWeights(data, specs);
  try {
    const input = Array.from({ length: width }, (_, index) => Math.sin(index + 0.5) / Math.sqrt(width));
    const expected = head.weights.map((row, i) => row.reduce((sum, value, j) => sum + value * input[j], head.bias[i]));
    const logits = tf.tidy(() => Array.from(tf.add(tf.matMul(tf.tensor2d([input]), decoded[specs[0].name]), decoded[specs[1].name]).dataSync()));
    assert(logits.every((value, index) => Math.abs(value - expected[index]) < 0.00001));
  } finally { tf.dispose(decoded); }
  const binary = Buffer.from(data);
  await writeFile("ai/vision/classifier.bin", binary);
  await writeFile("ai/vision/model.json", JSON.stringify({
    version: head.version, labels: head.labels, input: head.input, threshold: head.threshold, backbone: head.backbone,
    weights_sha256: createHash("sha256").update(binary).digest("hex"),
    weightsManifest: [{ paths: ["classifier.bin"], weights: specs }],
  }, null, 2) + "\n");
  console.log(`Verified TF.js weights and logits for ${classes} labels; ${binary.length} bytes.`);
} finally { kernel.dispose(); bias.dispose(); }

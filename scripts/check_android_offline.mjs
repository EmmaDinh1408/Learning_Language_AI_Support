// Use the forwarded WebView debugger of a dedicated, synthetic debug AVD only.
import { parseArgs } from "node:util";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

const { values } = parseArgs({ options: {
  port: { type: "string", default: "9224" }, "synthetic-avd": { type: "boolean" },
  taps: { type: "string", default: "100" }, "zipformer-trial": { type: "boolean" },
  "wav-manifest": { type: "string" },
} });
if (!values["synthetic-avd"] || !/^\d{1,5}$/.test(values.port)) throw new Error("Confirm --synthetic-avd and supply a loopback --port.");
const taps = Number(values.taps);
if (!Number.isInteger(taps) || taps < 2 || taps > 300) throw new Error("--taps must be between 2 and 300.");
const externalRecordings = [];
if (values["wav-manifest"]) {
  const path = await realpath(values["wav-manifest"]);
  const data = JSON.parse(await readFile(path, "utf8"));
  if (data.adultsConsented !== true || !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 40) {
    throw new Error("Supply 1–40 labeled WAVs from consenting adults only.");
  }
  for (const { file, text, language, essential } of data.rows) {
    if (typeof file !== "string" || isAbsolute(file) || !/\.wav$/i.test(file)
        || typeof text !== "string" || !text.trim() || text.length > 200 || !["vi", "en"].includes(language)) {
      throw new Error("Invalid WAV manifest row.");
    }
    const audioPath = await realpath(resolve(dirname(path), file));
    const relativePath = relative(dirname(path), audioPath);
    if (relativePath.startsWith("..") || isAbsolute(relativePath) || (await stat(audioPath)).size > 300_000) {
      throw new Error("WAV must be under the manifest directory and at most 300 KB.");
    }
    externalRecordings.push({ expected: text.trim(), language, essential: essential === true,
      pcmWavBase64: (await readFile(audioPath)).toString("base64") });
  }
}
const host = "127.0.0.1:" + values.port;
const targets = await (await fetch("http://" + host + "/json/list")).json();
const page = targets.find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw new Error("Start EVE in standalone mode and forward the WebView debugger.");
const address = new URL(page.webSocketDebuggerUrl);
if (address.protocol !== "ws:" || address.host !== host) throw new Error("Debugger must stay on loopback.");
const socket = new WebSocket(address);
try {
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const output = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for WebView.")), 240_000);
    socket.addEventListener("message", ({ data }) => {
      const response = JSON.parse(data);
      if (response.id !== 1) return;
      clearTimeout(timeout);
      const exception = response.result?.exceptionDetails?.exception;
      if (response.error || response.result?.exceptionDetails) {
        reject(new Error(exception?.description ?? response.error?.message ?? response.result.exceptionDetails.text));
      }
      else resolve(response.result.result.value);
    });
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: {
      expression: `(${probe.toString()})(${taps}, ${Boolean(values["zipformer-trial"])}, ${JSON.stringify(externalRecordings)})`,
      awaitPromise: true, returnByValue: true,
    } }));
  });
  console.log(JSON.stringify(output, null, 2));
} finally { socket.close(); }

async function probe(taps, zipformerTrial, externalRecordings) {
  const { user } = await (await fetch("/api/auth/session")).json();
  if (!["eve35-avd@example.test", "eve-upgrade-37@example.test"].includes(user?.email)) {
    throw new Error("Sign in with the synthetic AVD fixture before testing audio.");
  }
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const round = (value) => Math.round(value * 10) / 10;
  const p95 = (values) => values.length ? round([...values].sort((a,b) => a-b)[Math.ceil(values.length * 0.95) - 1]) : null;
  const $ = (selector) => document.querySelector(selector);
  const boardTab = [...document.querySelectorAll(".v2-navigation button")].find((node) => ["Bảng giao tiếp", "AAC Board"].includes(node.textContent.trim()));
  if (boardTab) boardTab.click();
  for (let count = 0; count < 50 && !$(".v2-card-grid button"); count++) await sleep(200);
  const card = $(".v2-card-grid button");
  if (!card) throw new Error("AAC board not available.");
  const starts = [], paints = [];
  const startAudio = AudioBufferSourceNode.prototype.start;
  let tapped = 0;
  AudioBufferSourceNode.prototype.start = function (...args) {
    starts.push(performance.now() - tapped);
    return startAudio.apply(this, args);
  };
  try {
    for (let index = 0; index < taps; index++) {
      [...document.querySelectorAll(".v2-sentence button")].find((button) => button.textContent.trim() === "Xóa cả câu")?.click();
      await frame();
      tapped = performance.now();
      card.click();
      await frame(); await frame();
      if (!$(".v2-sentence-words .eve-sentence-chip")) throw new Error("AAC card was not added.");
      paints.push(performance.now() - tapped);
      await sleep(index ? 210 : 1250);
    }
  } finally { AudioBufferSourceNode.prototype.start = startAudio; }
  const sizes = [];
  for (const zoom of [100, 200]) {
    document.documentElement.style.fontSize = zoom + "%";
    await frame();
    const box = card.getBoundingClientRect();
    sizes.push({ zoom, viewport: innerWidth, overflow_px: document.documentElement.scrollWidth - innerWidth,
      target: [Math.round(box.width), Math.round(box.height)] });
  }
  document.documentElement.style.fontSize = "";

  const json = (path, data) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const samples = {
    vi: ["Con muốn uống nước", "Bé đang đọc sách", "Đau", "Không muốn", "Giúp con", "Đi vệ sinh", "Con thích ăn chuối", "Quả táo màu đỏ"],
    en: ["I like trains", "I want some water", "Help me", "I feel sad"],
  };
  const availability = await (await fetch("/api/v2/speech/availability")).json();
  const essentialVietnamese = new Set(["Đau", "Không muốn", "Giúp con", "Đi vệ sinh"]);
  const recordings = externalRecordings.map(({ pcmWavBase64, ...entry }) => ({
    ...entry, tts_ms: null, audio: Uint8Array.from(atob(pcmWavBase64), (character) => character.charCodeAt(0)).buffer,
  }));
  const speech = [];
  for (const [language, utterances] of externalRecordings.length ? [] : Object.entries(samples)) {
    for (const expected of utterances) {
      const ttsStart = performance.now();
      const reply = await json("/api/v2/speech/synthesize", { text: expected, language });
      if (!reply.ok) throw new Error("TTS " + language + ": " + await reply.text());
      const bytes = await reply.arrayBuffer();
      const tts_ms = round(performance.now() - ttsStart);
      const decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes);
      const samples = decoded.getChannelData(0);
      if (!samples.some((sample) => Math.abs(sample) > 0.01)) throw new Error("Silent TTS");
      // Keep a short word such as “Đau” above the recording API's 300 ms minimum.
      const frames = Math.max(4800, samples.length);
      const wav = new DataView(new ArrayBuffer(44 + frames * 2));
      const text = (offset, value) => [...value].forEach((letter, index) => wav.setUint8(offset + index, letter.charCodeAt(0)));
      text(0, "RIFF"); wav.setUint32(4, 36 + frames * 2, true); text(8, "WAVEfmt ");
      wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
      wav.setUint32(24, 16000, true); wav.setUint32(28, 32000, true); wav.setUint16(32, 2, true);
      wav.setUint16(34, 16, true); text(36, "data"); wav.setUint32(40, frames * 2, true);
      samples.forEach((sample, index) => wav.setInt16(44 + index * 2, Math.max(-32768, Math.min(32767, sample * 32768)), true));
      recordings.push({ language, expected, tts_ms, audio: wav.buffer,
        essential: essentialVietnamese.has(expected) || expected === "Help me" });
    }
  }
  for (const engine of zipformerTrial ? ["vosk", "zipformer"] : ["vosk"]) {
    for (const { language, expected, tts_ms, audio, essential } of recordings) {
      if (engine === "zipformer" && language !== "vi") continue;
      const headers = { "Content-Type": "audio/wav", "X-Speech-Language": language };
      if (engine === "zipformer") headers["X-Eve-Speech-Trial"] = engine;
      const sttStart = performance.now();
      const transcript = await fetch("/api/v2/speech/transcribe", { method: "POST", body: audio, headers });
      if (!transcript.ok) throw new Error(`${engine} ${language} (${expected}): ${await transcript.text()}`);
      const result = await transcript.json();
      speech.push({ engine, language, expected, recognized: result.text, tts_ms, essential,
        stt_ms: round(performance.now() - sttStart) });
    }
  }
  const normalized = (value) => value.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").trim();
  const distance = (left, right) => {
    let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (const [index, item] of left.entries()) {
      const row = [index + 1];
      for (const [column, value] of right.entries()) {
        row.push(Math.min(previous[column + 1] + 1, row[column] + 1, previous[column] + (item !== value)));
      }
      previous = row;
    }
    return previous[right.length];
  };
  const totals = {}, essentialTotals = {};
  for (const line of speech) {
    const expected = normalized(line.expected);
    const actual = normalized(line.recognized);
    const words = (value) => value.split(/\s+/).filter(Boolean);
    const letters = (value) => [...value.replace(/\s/g, "")];
    const group = `${line.engine}_${line.language}`;
    const tally = totals[group] ??= { count: 0, word_edits: 0, words: 0, char_edits: 0, characters: 0, exact: 0, latency: [] };
    const wordEdits = distance(words(expected), words(actual));
    const charEdits = distance(letters(expected), letters(actual));
    if (line.essential) {
      const essential = essentialTotals[group] ??= { count: 0, exact: 0 };
      essential.count++;
      essential.exact += expected === actual;
    }
    tally.count++; tally.word_edits += wordEdits; tally.words += words(expected).length;
    tally.char_edits += charEdits; tally.characters += letters(expected).length;
    tally.exact += expected === actual; tally.latency.push(line.stt_ms);
    line.wer = round(100 * wordEdits / words(expected).length);
    line.cer = round(100 * charEdits / letters(expected).length);
  }
  for (const tally of Object.values(totals)) {
    tally.wer_pct = round(100 * tally.word_edits / tally.words);
    tally.cer_pct = round(100 * tally.char_edits / tally.characters);
    tally.first_stt_ms = tally.latency[0];
    tally.warm_stt_p95_ms = p95(tally.latency.slice(1));
    delete tally.latency;
  }
  return { availability, aac_samples: paints.length, cold_aac_ms: round(paints[0]), aac_p95_ms: p95(paints.slice(1)),
    audio_starts: starts.length, first_clip_ms: starts.length ? round(starts[0]) : null,
    warm_clip_p95_ms: p95(starts.slice(1)), sizes, totals, essential_totals: essentialTotals, speech };
}

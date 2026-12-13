// Run from the project root. Compare bundled Piper inputs and existing WAV fixtures offline.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const modelName = "vi_VN-vais1000-medium";
const desktopDir = "backend/models/piper";
const androidDir = `backend/models/android-toolchain/vits-piper-${modelName}`;
const modelFile = `${modelName}.onnx`;
const fixtureDir = "docs/testing/vietnamese-tts/rc26-runtime";

async function sha256(path) {
  const digest = createHash("sha256");
  for await (const block of createReadStream(path)) digest.update(block);
  return digest.digest("hex");
}

function inspectWav(wav, range) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw Error("Expected a RIFF WAV");
  }
  let rate;
  let pcm;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > wav.length) throw Error("Truncated WAV");
    if (name === "fmt ") {
      if (size < 16 || wav.readUInt16LE(start) !== 1 ||
          wav.readUInt16LE(start + 2) !== 1 || wav.readUInt16LE(start + 14) !== 16) {
        throw Error("Expected mono PCM16");
      }
      rate = wav.readUInt32LE(start + 4);
    }
    if (name === "data") pcm = wav.subarray(start, end);
    offset = end + size % 2;
  }
  if (!rate || !pcm?.length || pcm.length % 2) throw Error("Missing PCM16 data");
  if (range) {
    const [start, count] = range;
    if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count <= 0 ||
        2 * (start + count) > pcm.length) throw Error("Invalid clip offset");
    pcm = pcm.subarray(2 * start, 2 * (start + count));
  }
  const frames = pcm.length / 2;
  let clipped = 0;
  let peak = 0;
  let sum = 0;
  let squares = 0;
  let firstAboveThreshold = -1;
  let lastAboveThreshold = -1;
  for (let frame = 0; frame < frames; frame++) {
    const sample = pcm.readInt16LE(frame * 2);
    const level = Math.abs(sample);
    if (sample === -32768 || sample === 32767) clipped++;
    peak = Math.max(peak, level);
    sum += sample;
    squares += sample * sample;
    if (level >= 328) {
      if (firstAboveThreshold < 0) firstAboveThreshold = frame;
      lastAboveThreshold = frame;
    }
  }
  const ms = frames => Math.round(frames * 1000 / rate * 10) / 10;
  return {
    rate, frames, durationMs: ms(frames), clipped, peak, dc: Math.round(sum / frames * 100) / 100,
    rms: Math.round(Math.sqrt(squares / frames)),
    leadingBelowMinus40dBFSms: firstAboveThreshold < 0 ? null : ms(firstAboveThreshold),
    trailingBelowMinus40dBFSms: lastAboveThreshold < 0 ? null : ms(frames - 1 - lastAboveThreshold),
    sha256: createHash("sha256").update(range ? pcm : wav).digest("hex"),
  };
}

const config = JSON.parse(await readFile(join(desktopDir, modelFile + ".json"), "utf8"));
const androidTokens = new Map();
for (const row of (await readFile(join(androidDir, "tokens.txt"), "utf8")).split(/\r?\n/)) {
  if (!row.length) continue;
  const fields = /^(.*)\s+(\d+)$/.exec(row);
  if (!fields) throw Error(`Unrecognized token row: ${JSON.stringify(row)}`);
  // Sherpa emits a double-space row for the literal space character.
  androidTokens.set(/^\s*$/.test(fields[1]) ? " " : fields[1], Number(fields[2]));
}
const mapDifferences = Object.entries(config.phoneme_id_map)
  .filter(([symbol, ids]) => ids.length !== 1 || androidTokens.get(symbol) !== ids[0])
  .map(([symbol, ids]) => ({ symbol, desktop: ids, android: androidTokens.get(symbol) ?? null }));
const [desktopModelSha256, androidModelSha256] = await Promise.all([
  sha256(join(desktopDir, modelFile)), sha256(join(androidDir, modelFile)),
]);
console.log(JSON.stringify({
  desktopModelSha256, androidModelSha256, phonemeType: config.phoneme_type, language: config.espeak.voice,
  inference: config.inference, desktopTokens: Object.keys(config.phoneme_id_map).length,
  androidTokens: androidTokens.size, mapDifferences,
}));

function quantize(samples, rate) {
  if (!samples.length || samples.length % 4) throw Error("Invalid float PCM");
  const frames = samples.length / 4;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(frames * 2, 40);
  for (let frame = 0; frame < frames; frame++) {
    const sample = samples.readFloatLE(frame * 4);
    if (!Number.isFinite(sample)) throw Error("Non-finite model output");
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + frame * 2);
  }
  return wav;
}

if (process.argv.includes("--clip-inventory")) {
  const index = JSON.parse(await readFile("frontend/public/voice/clips.json", "utf8")).vi;
  const wav = await readFile("frontend/public/voice/vi.wav");
  const { cards } = JSON.parse(await readFile("frontend/src/content.json", "utf8"));
  const labels = new Map(cards.map(card => [card.id, card.vi]));
  const clips = Object.entries(index.clips).map(([id, range]) => ({
    id, displayText: labels.get(id) ?? null, offsetFrames: range[0], ...inspectWav(wav, range),
  }));
  if (clips.some(clip => clip.rate !== index.sampleRate)) throw Error("Clip sample rate mismatch");
  console.log(JSON.stringify({ wavSha256: createHash("sha256").update(wav).digest("hex"),
    packagedCardCount: clips.filter(clip => clip.displayText !== null).length, clips }, null, 2));
  process.exit(0);
}

const outIndex = process.argv.indexOf("--compare-graphs");
const out = outIndex < 0 ? null : resolve(process.argv[outIndex + 1]);
if (out) await mkdir(out, { recursive: true });
const fixtures = [["ca", "Cá"], ["chao", "Chào"], ["xin-chao", "Xin chào"]];
if (out) fixtures.push(["ong", "Ông"], ["ong-noi", "Ông nội"], ["noi-chuyen", "Nói chuyện"]);
for (const [file, text] of fixtures) {
  const phonemes = spawnSync("node", ["frontend/phonemize.mjs", config.espeak.voice], {
    input: text.normalize("NFC"), encoding: "utf8",
  });
  if (phonemes.status !== 0) throw Error(phonemes.stderr || "Desktop WASM phonemizer failed");
  const wasmPhonemes = JSON.parse(phonemes.stdout).map(sentence => [...sentence.normalize("NFD")]);
  const wasmSymbolIds = wasmPhonemes.map(sentence => sentence.map(symbol => config.phoneme_id_map[symbol] ?? null));
  if (out) {
    const pad = androidTokens.get("_");
    // Piper's public token convention: BOS, blank, each symbol plus blank, EOS.
    const blankPaddedIds = [androidTokens.get("^"), pad,
      ...wasmPhonemes[0].flatMap(symbol => [androidTokens.get(symbol), pad]), androidTokens.get("$")];
    if (wasmPhonemes.length !== 1 || blankPaddedIds.some(id => id === undefined)) {
      throw Error("Graph comparison requires one sentence whose symbols are shared");
    }
    const graphs = {};
    for (const [name, directory] of [["desktop", desktopDir], ["android", androidDir]]) {
      const raw = spawnSync("py", ["-3", "-c",
        "import json,sys,numpy as n,onnxruntime as o; ids=json.loads(sys.argv[2]); feed=dict(input=n.array([ids],n.int64),input_lengths=n.array([len(ids)],n.int64),scales=n.array(json.loads(sys.argv[3]),n.float32),sid=n.array([0],n.int64)); session=o.InferenceSession(sys.argv[1],providers=['CPUExecutionProvider']); sys.stdout.buffer.write(session.run(None,{x.name:feed[x.name] for x in session.get_inputs()})[0].astype('<f4').tobytes())",
        join(directory, modelFile), JSON.stringify(blankPaddedIds),
        JSON.stringify([config.inference.noise_scale, config.inference.length_scale, config.inference.noise_w]),
      ]);
      if (raw.status !== 0) throw Error(raw.stderr?.toString() || "ONNX graph comparison failed");
      const wav = quantize(raw.stdout, config.audio.sample_rate);
      await writeFile(join(out, `${file}-${name}-graph.wav`), wav, { flag: "wx" });
      graphs[name] = {
        floatSha256: createHash("sha256").update(raw.stdout).digest("hex"),
        wav: inspectWav(wav),
      };
    }
    console.log(JSON.stringify({ text, wasmPhonemes, blankPaddedIds, graphs }));
  } else {
    const desktop = spawnSync("py", ["-3", "-c",
      "from model.speech_synthesis import synthesize_vietnamese; import sys; sys.stdout.buffer.write(synthesize_vietnamese(sys.argv[1]))", text]);
    if (desktop.status !== 0) throw Error(desktop.stderr?.toString() || "Piper desktop failed");
    console.log(JSON.stringify({
      text, wasmPhonemes, wasmSymbolIds, desktop: inspectWav(desktop.stdout),
      android: inspectWav(await readFile(join(fixtureDir, file + ".wav"))),
    }));
  }
}

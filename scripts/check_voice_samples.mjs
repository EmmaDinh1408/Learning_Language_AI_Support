// Screen the checked-in synthetic Piper recordings using the local Vosk model.
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

const corpus = [
  ["lich-hom-nay", "Lịch hôm nay"], ["ngay-mai", "Ngày mai"],
  ["noi-chuyen", "Nói chuyện"], ["luyen-noi", "Luyện nói"],
  ["english-control-schedule", "Schedule", "en"],
];
const extra = [
  ["sentences/con-mu-n-n-c-m", "Con muốn ăn cơm"],
  ["sentences/con-mu-n-xem-phim", "Con muốn xem phim"],
];

function readPcm16(wav) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") throw Error("Invalid WAV");
  let rate;
  let pcm;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > wav.length) throw Error("Truncated WAV chunk");
    if (id === "fmt ") {
      if (size < 16 || wav.readUInt16LE(start) !== 1 || wav.readUInt16LE(start + 2) !== 1 || wav.readUInt16LE(start + 14) !== 16) {
        throw Error("Expected mono PCM16");
      }
      rate = wav.readUInt32LE(start + 4);
    }
    if (id === "data") pcm = wav.subarray(start, start + size);
    offset = start + size + size % 2;
  }
  if (!rate || !pcm?.length || pcm.length % 2) throw Error("Missing PCM16");
  return {rate, pcm};
}

function wav16k({rate, pcm}) {
  const count = pcm.length / 2;
  const frames = Math.max(4800, Math.round(count * 16000 / rate));
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const position = i * rate / 16000;
    const left = Math.floor(position);
    if (left >= count) break;
    const a = pcm.readInt16LE(left * 2);
    const b = pcm.readInt16LE(Math.min(count - 1, left + 1) * 2);
    wav.writeInt16LE(Math.round(a + (b - a) * (position - left)), 44 + 2 * i);
  }
  return wav;
}

function errors(expected, actual) {
  const dp = [Array.from({ length: actual.length + 1 }, (_, j) => [0, j, 0])];
  const total = (counts) => counts.reduce((sum, n) => sum + n, 0);
  for (let i = 1; i <= expected.length; i++) {
    const row = [[i, 0, 0]];
    for (let j = 1; j <= actual.length; j++) {
      const [d, a, s] = dp[i - 1][j - 1];
      if (expected[i - 1] === actual[j - 1]) row.push([d, a, s]);
      else {
        const drop = [...dp[i - 1][j]]; drop[0]++;
        const add = [...row[j - 1]]; add[1]++;
        row.push([[d, a, s + 1], drop, add].sort((x, y) => total(x) - total(y))[0]);
      }
    }
    dp.push(row);
  }
  return dp[expected.length][actual.length];
}

const normalize = (text) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu," ").replace(/\s+/g," ").trim();
const unaccent = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
const words = text => text ? text.split(" ") : [];
const direct = process.argv.includes("--direct");
const directory = direct ? await mkdtemp(join(tmpdir(), "eve-voice-samples-")) : undefined;
const directSamples = [
  ["ca", "Cá"], ["con-ca", "Con cá"], ["con-muon-an-ca", "Con muốn ăn cá"],
  ["chao", "Chào"], ["xin-chao", "Xin chào"], ["con-xin-chao-me", "Con xin chào mẹ"],
];
const extendedSamples = [
  "Có", "Không", "Ăn", "Uống", "Đi", "Về", "Con", "Cơm", "Chó", "Chơi", "Chờ", "Chọn", "Chữ",
  "Sách", "Nhà", "Mẹ", "Ba", "Cừu", "Cửa", "Cốc", "Cây", "Cô", "Cảm ơn",
  "Chân", "Chạy", "Cháo", "Chanh", "Kem", "Quả", "Trà", "Thỏ", "Tay", "Sơn", "Xe",
  "Nón", "Nhện", "Ngô", "Nghỉ", "Con chào mẹ", "Con muốn ăn cơm", "Con muốn uống nước",
  "Con muốn đi chơi", "Con muốn xem phim", "Con thích con cừu", "Con không muốn nói nữa",
  "Lịch hôm nay", "Ngày mai", "Nói chuyện", "Luyện nói",
].map((text, index) => [`voice-${String(index + 1).padStart(2, "0")}`, text]);
const directCorpus = process.argv.includes("--extended") ? [...directSamples, ...extendedSamples] : directSamples;
const android = process.argv.includes("--android");
const graphs = process.argv.includes("--graphs");
const zipformer = process.argv.includes("--zipformer");
if ([android, direct, graphs].filter(Boolean).length > 1 || (zipformer && !graphs)) {
  throw Error("Select one audio source. --zipformer requires --graphs.");
}
const graphSamples = [["ca", "Cá"], ["chao", "Chào"], ["xin-chao", "Xin chào"],
  ["ong", "Ông"], ["ong-noi", "Ông nội"], ["noi-chuyen", "Nói chuyện"]];
const groups = direct ? [["direct-piper", directCorpus]]
  : android ? [["rc26-runtime", [directSamples[0], directSamples[3], directSamples[4]]]]
  : graphs ? [["graph-parity", graphSamples.flatMap(([id, text]) =>
    ["desktop", "android"].map(graph => [`${id}-${graph}-graph`, text]))]]
  : [["before-android-defaults", corpus], ["after-android-config", [...corpus, ...extra]]];
if (directory) console.log(JSON.stringify({directory}));
const graphTotals = {};
for (const [group, samples] of groups) {
  for (const [file, expected, lang = "vi"] of samples) {
    let wav;
    if (directory) {
      const generated = spawnSync("py", ["-3", "-c",
        "from model.speech_synthesis import synthesize_vietnamese; import sys; sys.stdout.buffer.write(synthesize_vietnamese(sys.argv[1]))", expected]);
      if (generated.status !== 0) throw Error(generated.stderr?.toString() || "Local Piper failed");
      wav = generated.stdout;
      await writeFile(join(directory, file + ".wav"), wav, {flag: "wx"});
    } else {
      wav = await readFile(new URL(`../docs/testing/vietnamese-tts/${group}/${file}.wav`, import.meta.url));
    }
    const pcm = readPcm16(wav);
    const started = performance.now();
    const spoken = spawnSync("py", ["-3", "-c",
      zipformer
        ? "from model.speech_recognition import read_speech_pcm, _transcribe_vietnamese; import sys; print(_transcribe_vietnamese(read_speech_pcm(sys.stdin.buffer.read())))"
        : "from model.speech_recognition import transcribe_wav; import sys; print(transcribe_wav(sys.stdin.buffer.read(), sys.argv[1]))", lang], {
      input: wav16k(pcm), encoding: "utf8",
      env: {...process.env, PYTHONIOENCODING: "utf-8",
        ...(zipformer ? {} : { EVE_ZIPFORMER_MODEL_VI: "__eve_audit_force_vosk_only__" })},
    });
    if (spoken.status !== 0) throw Error(spoken.stderr || "Local recognition failed");
    const actual = spoken.stdout.trim();
    const ref = normalize(expected);
    const hyp = normalize(actual);
    const [deleted, added, substituted] = errors(words(ref), words(hyp));
    const chars = errors([...ref], [...hyp]).reduce((sum, n) => sum + n, 0);
    if (graphs) {
      const graph = file.endsWith("-desktop-graph") ? "desktop" : "android";
      const total = graphTotals[graph] ??= { count: 0, exact: 0, empty: 0, wordEdits: 0, words: 0, charEdits: 0, chars: 0 };
      total.count++;
      total.exact += Number(ref === hyp);
      total.empty += Number(!hyp);
      total.wordEdits += deleted + added + substituted;
      total.words += words(ref).length;
      total.charEdits += chars;
      total.chars += [...ref].length;
    }
    console.log(JSON.stringify({
      group, file, lang, engine: zipformer ? "zipformer" : "vosk",
      expected, normalized: expected.normalize("NFC"), actual, exact: ref === hyp, empty: !hyp,
      diacriticOnly: ref !== hyp && unaccent(ref) === unaccent(hyp),
      deleted, added, substituted, words: words(ref).length,
      charErrors: chars, characters: [...ref].length, wallMs: Math.round(performance.now() - started),
      sampleRate: pcm.rate, audioMs: Math.round(pcm.pcm.length * 500 / pcm.rate),
      sha256: createHash("sha256").update(wav).digest("hex"),
    }));
  }
}
if (graphs) console.log(JSON.stringify({ engine: zipformer ? "zipformer" : "vosk", graphTotals }));

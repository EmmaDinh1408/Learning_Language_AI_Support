import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  language: { type: "string", default: "vi" },
  text: { type: "string" },
  out: { type: "string" },
  port: { type: "string", default: "9224" },
} });
if (!values.text?.trim() || !values.out || !["vi", "en"].includes(values.language) || !/^\d{1,5}$/.test(values.port)) {
  throw new Error("Provide --text, --out, optional --language vi|en, and a loopback --port.");
}
const root = resolve("docs/testing/vietnamese-tts");
const output = resolve(values.out);
const relativeOutput = relative(root, output);
if (!isAbsolute(root) || relativeOutput === ".." || relativeOutput.startsWith(`..${sep}`) || isAbsolute(relativeOutput)) {
  throw new Error("Audio samples must be written under docs/testing/vietnamese-tts.");
}
const host = `127.0.0.1:${values.port}`;
const pages = await (await fetch(`http://${host}/json/list`)).json();
const page = pages.find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw new Error("No packaged EVE WebView is available on the loopback debugger.");
const endpoint = new URL(page.webSocketDebuggerUrl);
if (endpoint.protocol !== "ws:" || endpoint.host !== host) throw new Error("The debugger must use the specified loopback port.");
const socket = new WebSocket(endpoint);
let id = 0;
try {
  await new Promise((resolveOpen, reject) => {
    socket.addEventListener("open", resolveOpen, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const evaluate = (expression) => new Promise((resolveReply, reject) => {
    const requestId = ++id;
    const timeout = setTimeout(() => reject(new Error("Android TTS capture timed out.")), 120_000);
    const onMessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id !== requestId) return;
      clearTimeout(timeout);
      socket.removeEventListener("message", onMessage);
      if (message.error || message.result?.exceptionDetails) {
        reject(new Error(message.result?.exceptionDetails?.exception?.description || message.error?.message || "WebView evaluation failed."));
      } else resolveReply(message.result?.result?.value);
    };
    socket.addEventListener("message", onMessage);
    socket.send(JSON.stringify({ id: requestId, method: "Runtime.evaluate", params: {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    } }));
  });
  const expression = `(${async function(text, language) {
    const response = await fetch("/api/v2/speech/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language }),
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return { status: response.status, type: response.headers.get("content-type"), data: btoa(binary) };
  }.toString()})(${JSON.stringify(values.text)}, ${JSON.stringify(values.language)})`;
  const result = await evaluate(expression);
  if (!result || result.status !== 200 || result.type?.split(";")[0] !== "audio/wav" || typeof result.data !== "string") {
    throw new Error(`Native TTS failed: ${JSON.stringify({ status: result?.status, type: result?.type })}`);
  }
  const wav = Buffer.from(result.data, "base64");
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Android TTS returned malformed WAV data.");
  }
  const sampleRate = wav.readUInt32LE(24);
  const channels = wav.readUInt16LE(22);
  const bitsPerSample = wav.readUInt16LE(34);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, wav);
  console.log(JSON.stringify({
    text: values.text,
    language: values.language,
    output: relative(resolve("."), output),
    bytes: wav.length,
    sampleRate,
    channels,
    bitsPerSample,
    sha256: createHash("sha256").update(wav).digest("hex"),
  }, null, 2));
} finally {
  socket.close();
}

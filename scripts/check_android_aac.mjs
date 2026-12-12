// Exercise real playback in the packaged WebView of a synthetic Android emulator.
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "synthetic-avd": { type: "boolean" }, all: { type: "boolean" }, port: { type: "string", default: "9224" },
} });
if (!values["synthetic-avd"] || !/^\d{1,5}$/.test(values.port)) throw Error("Use a synthetic AVD and a loopback port.");
const host = "127.0.0.1:" + values.port;
const pages = await (await fetch("http://" + host + "/json/list")).json();
const page = pages.find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw Error("The packaged WebView is unavailable.");
const endpoint = new URL(page.webSocketDebuggerUrl);
if (endpoint.protocol !== "ws:" || endpoint.host !== host) throw Error("Debugger must be on loopback.");
const socket = new WebSocket(endpoint);
try {
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const result = await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(Error("AAC run timed out")), values.all ? 900_000 : 120_000);
    socket.onmessage = ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.id !== 1) return;
      clearTimeout(deadline);
      if (reply.error || reply.result.exceptionDetails) {
        reject(Error(reply.result?.exceptionDetails?.exception?.description || reply.error?.message || "AAC script failed"));
      } else resolve(reply.result.result.value);
    };
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: {
      expression: "(" + playback.toString() + ")(" + Boolean(values.all) + ")",
      awaitPromise: true, returnByValue: true, userGesture: true,
    } }));
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  socket.close();
}

async function playback(all) {
  const { user } = await (await fetch("/api/auth/session")).json();
  if (user && !["eve35-avd@example.test", "eve-upgrade-37@example.test"].includes(user.email)) {
    throw Error("This WebView is signed in to a non-test account.");
  }
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const button = (...labels) => [...document.querySelectorAll("button")].find((item) => labels.includes(item.textContent.trim()));
  button("Tiếp tục mà không dùng tài khoản", "Continue without an account")?.click();
  button("Bảng giao tiếp", "AAC Board")?.click();
  const originalStart = AudioBufferSourceNode.prototype.start;
  const originalPlay = HTMLMediaElement.prototype.play;
  const completions = [];
  AudioBufferSourceNode.prototype.start = function (...args) {
    originalStart.apply(this, args);
    this.addEventListener("ended", () => completions.push("buffer"), { once: true });
  };
  HTMLMediaElement.prototype.play = async function (...args) {
    await originalPlay.apply(this, args);
    this.addEventListener("ended", () => completions.push("media"), { once: true });
  };
  const results = [];
  const waitForAudio = async (trigger, minimum = 1) => {
    const count = completions.length;
    trigger.click();
    for (let i = 0; i < 120 && completions.length < count + minimum; i++) await delay(125);
    return completions.slice(count);
  };
  const initialLang = document.querySelector(".v2-language-picker [aria-pressed=true]")?.lang;
  try {
    for (const lang of ["vi", "en"]) {
      document.querySelector(".v2-language-picker [lang=" + lang + "]")?.click();
      await delay(1800);
      const cards = [...document.querySelectorAll(".v2-card-grid .eve-aac-card")];
      if (cards.length < 166) throw Error("Expected 166 speakable cards in the All tab.");
      const clear = button("Xóa cả câu", "Clear");
      const report = { lang, inventory: cards.length, cardsPlayed: 0, failures: [] };
      for (const card of all ? cards : [cards[0], cards[49], cards[50], cards[165]]) {
        if ((await waitForAudio(card)).length) report.cardsPlayed++;
        else report.failures.push(card.querySelector(".eve-aac-card-label").textContent);
      }
      clear.click();
      await delay(1500);
      cards[0].click();
      await delay(1400);
      cards[50].click();
      await delay(1800);
      report.sentenceWords = [...document.querySelectorAll(".v2-sentence-words .eve-sentence-chip")].map((item) => item.textContent.trim());
      const speak = button("Phát cả câu", "Speak sentence");
      report.sentence = await waitForAudio(speak);
      report.replay = await waitForAudio(speak);
      clear.click();
      results.push(report);
    }
    if (results.some((row) => row.failures.length || !row.sentence.length || !row.replay.length || row.sentenceWords.length !== 2)) {
      throw Error(JSON.stringify(results));
    }
    return { guest: !user, results };
  } finally {
    AudioBufferSourceNode.prototype.start = originalStart;
    HTMLMediaElement.prototype.play = originalPlay;
    if (initialLang) document.querySelector(".v2-language-picker [lang=" + initialLang + "]")?.click();
  }
}

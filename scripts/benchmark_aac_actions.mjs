import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "synthetic-avd": { type: "boolean" }, port: { type: "string", default: "9224" },
} });
if (!values["synthetic-avd"] || !/^\d{1,5}$/.test(values.port)) {
  throw new Error("Use --synthetic-avd with a dedicated synthetic Android WebView.");
}
const host = "127.0.0.1:" + values.port;
const page = (await (await fetch("http://" + host + "/json/list")).json())
  .find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw new Error("Open standalone EVE and forward its WebView debugger.");
const endpoint = new URL(page.webSocketDebuggerUrl);
if (endpoint.protocol !== "ws:" || endpoint.host !== host) throw new Error("Expected a loopback WebView debugger.");
const { cards, categories } = JSON.parse(await readFile(new URL("../frontend/src/content.json", import.meta.url), "utf8"));
const socket = new WebSocket(endpoint);
let timer;
try {
  const result = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("AAC actions benchmark timed out.")), 180_000);
    socket.addEventListener("error", reject, { once: true });
    socket.addEventListener("open", () => socket.send(JSON.stringify({
      id: 1, method: "Runtime.evaluate", params: {
        expression: `(${probe.toString()})(${JSON.stringify(cards)},${JSON.stringify(categories)})`,
        awaitPromise: true, returnByValue: true, userGesture: true,
      },
    })), { once: true });
    socket.addEventListener("message", ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.id !== 1) return;
      const error = reply.result?.exceptionDetails;
      if (error || reply.error) reject(new Error(error?.exception?.description ?? reply.error?.message ?? error.text));
      else resolve(reply.result.result.value);
    });
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  clearTimeout(timer);
  socket.close();
}

async function probe(cards, categories) {
  const session = await (await fetch("/api/auth/session")).json();
  if (session.user && !session.user.email?.endsWith("@example.test")) throw new Error("A synthetic account is required.");
  const cases = {
    vi: [["I", "want", "drink", "water"], ["I", "hurt", "help"], ["I", "want", "bathroom"],
      ["I", "no", "want", "eat"], ["I", "want", "play", "friend"], ["please", "help", "mom"]],
    en: [["I", "want", "drink", "milk"], ["I", "hurt", "help"], ["I", "want", "bathroom"],
      ["I", "want", "eat", "bread"], ["I", "want", "read", "more"], ["please", "help", "dad"]],
  };
  const modes = ["all_cards", "topics_only", "topics_with_suggestions"];
  const results = [];
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const settled = async () => { await frame(); await frame(); };
  const button = (selector, label) => [...document.querySelectorAll(selector)]
    .find((element) => !element.disabled && element.textContent.trim() === label);
  const click = async (selector, label) => {
    const element = button(selector, label);
    if (!element) throw new Error("Missing button: " + label);
    element.click();
    await settled();
  };
  const selectedWords = () => [...document.querySelectorAll(".v2-sentence-words span")].map((word) => word.textContent);

  for (const [locale, phrases] of Object.entries(cases)) {
    const vi = locale === "vi";
    await click("button", vi ? "Tiếng Việt" : "English");
    if (!document.querySelector(".v2-board")) await click("button", vi ? "Bảng giao tiếp" : "Communication board");
    const all = vi ? "Tất cả" : "All";
    const chosen = new Map(cards.map((card) => [card.id, card]));
    const topics = new Map(categories.map((category) => [category.id, category[locale]]));
    for (const [index, phrase] of phrases.entries()) {
      // Rotate run order so one strategy does not always precede the others.
      for (let offset = 0; offset < modes.length; offset++) {
        const mode = modes[(index + offset) % modes.length];
        if (selectedWords().length) await click(".v2-sentence button", vi ? "Xóa cả câu" : "Clear sentence");
        await click(".v2-topics button", all);
        window.scrollTo({ top: 0, behavior: "instant" });
        await settled();
        const stats = { locale, phrase, mode, taps: 0, topic_taps: 0, suggestion_taps: 0,
          scroll_moves: 0, scroll_css_px: 0, card_to_paint_ms: [] };
        const bringIntoView = async (target) => {
          if (!target) throw new Error("Target card not found.");
          const before = window.scrollY;
          target.scrollIntoView({ block: "nearest", behavior: "instant" });
          await frame();
          const displacement = Math.abs(window.scrollY - before);
          if (displacement > 0) {
            stats.scroll_moves++;
            stats.scroll_css_px += displacement;
          }
        };
        let category = "";
        for (const [position, id] of phrase.entries()) {
          const card = chosen.get(id);
          if (!card) throw new Error("Unknown benchmark card: " + id);
          const label = card[locale];
          // Each condition gets the same time for React and the optional local recommendation.
          await wait(150);
          let source = mode === "topics_with_suggestions" ? button(".v2-aac-suggestions button", label) : undefined;
          if (source) stats.suggestion_taps++;
          else {
            if (mode !== "all_cards" && category !== card.category) {
              const filter = button(".v2-topics button", topics.get(card.category));
              await bringIntoView(filter);
              filter.click();
              stats.taps++;
              stats.topic_taps++;
              category = card.category;
              await settled();
            }
            source = button(".v2-card-grid button", label);
          }
          await bringIntoView(source);
          const before = performance.now();
          source.click();
          stats.taps++;
          await settled();
          stats.card_to_paint_ms.push(Math.round((performance.now() - before) * 10) / 10);
          if (selectedWords().length !== position + 1 || selectedWords().at(-1) !== label) {
            throw new Error("Wrong sentence state for " + phrase.join(", "));
          }
        }
        results.push(stats);
      }
    }
  }
  const percentile95 = (numbers) => {
    const sorted = [...numbers].sort((a, b) => a - b);
    return sorted[Math.ceil(sorted.length * 0.95) - 1];
  };
  const summarize = (mode) => {
    const selected = results.filter((row) => row.mode === mode);
    const sum = (field) => selected.reduce((total, row) => total + row[field], 0);
    return { phrases: selected.length, total_taps: sum("taps"), topic_taps: sum("topic_taps"),
      suggestion_taps: sum("suggestion_taps"), scroll_moves: sum("scroll_moves"),
      scroll_css_px: Math.round(sum("scroll_css_px")),
      p95_card_to_two_frames_ms: percentile95(selected.flatMap((row) => row.card_to_paint_ms)) };
  };
  return { simulated: true, signed_in: Boolean(session.user), viewport_css_px: [innerWidth, innerHeight],
    strategies: Object.fromEntries(modes.map((mode) => [mode, summarize(mode)])), trials: results };
}

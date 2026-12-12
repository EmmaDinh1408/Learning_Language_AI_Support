import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "synthetic-avd": { type: "boolean" }, stage: { type: "string" }, port: { type: "string", default: "9224" },
} });
if (!values["synthetic-avd"] || !["seed", "verify", "voice", "profiles", "practice"].includes(values.stage) || !/^\d{1,5}$/.test(values.port)) {
  throw new Error("Use --synthetic-avd and --stage seed|verify|voice|profiles|practice on the dedicated loopback WebView.");
}
const host = "127.0.0.1:" + values.port;
const pages = await (await fetch("http://" + host + "/json/list")).json();
const page = pages.find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw new Error("Start standalone EVE and forward the WebView debugger.");
const address = new URL(page.webSocketDebuggerUrl);
if (address.protocol !== "ws:" || address.host !== host) throw new Error("Debugger must stay on loopback.");
const socket = new WebSocket(address);
try {
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Upgrade probe timed out.")), 45_000);
    socket.addEventListener("error", reject, { once: true });
    socket.addEventListener("open", () => socket.send(JSON.stringify({
      id: 1, method: "Runtime.evaluate", params: {
        expression: `(${probe.toString()})(${JSON.stringify(values.stage)})`,
        awaitPromise: true, returnByValue: true, userGesture: true,
      },
    })), { once: true });
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      if (message.id !== 1) return;
      clearTimeout(timer);
      const error = message.result?.exceptionDetails;
      if (error || message.error) reject(new Error(error?.exception?.description ?? message.error?.message ?? error.text));
      else resolve(message.result.result.value);
    });
  });
  console.log(JSON.stringify(result));
} finally { socket.close(); }

async function probe(stage) {
  if (stage === "practice") {
    const identity = await (await fetch("/api/auth/session")).json();
    if (identity.user?.email !== "eve-upgrade-37@example.test") throw new Error("Select the synthetic upgrade fixture before the practice test.");
    const wait = async (predicate, label) => {
      for (let i = 0; i < 60; i++) {
        const value = predicate();
        if (value) return value;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      throw new Error("Practice screen did not expose " + label);
    };
    const button = (name) => [...document.querySelectorAll("button")].find(element =>
      !element.disabled && (element.textContent.trim() === name || element.getAttribute("aria-label") === name));
    const tap = async (name) => (await wait(() => button(name), name)).click();
    const observations = [];
    const original = document.documentElement.lang;
    try {
      for (const lang of ["vi", "en"]) {
        const vi = lang === "vi";
        await tap(vi ? "Tiếng Việt" : "English");
        await tap(vi ? "Luyện nói" : "Practice");
        for (const name of vi ? ["Từ vựng", "Mẫu câu"] : ["Vocabulary", "Sentence patterns"]) {
          await tap(name);
          const mic = await wait(() => button(vi ? "Bắt đầu nói" : "Start speaking"), "enabled microphone in " + name);
          const box = mic.getBoundingClientRect();
          if (box.height < 44 || box.width < 44) throw new Error("Small microphone target in " + name);
          mic.click();
          const stop = await wait(() => button(vi ? "Dừng và nghe kết quả" : "Stop and check"), "recording in " + name);
          const recording = () => JSON.parse(window.EveAndroidBridge.getMicStatus(window.__EVE_ANDROID_TOKEN__)).recording === true;
          await wait(recording, "native microphone active");
          await new Promise(resolve => setTimeout(resolve, 700));
          stop.click();
          await wait(() => !recording(), "native microphone stopped");
          await wait(() => button(vi ? "Bắt đầu nói" : "Start speaking"), "microphone ready to retry");
          const status = [...document.querySelectorAll('[role="status"]')].map(node => node.textContent).join(" ");
          if (!status.includes(vi ? "EVE chưa nghe rõ" : "EVE didn't hear clearly")) throw new Error("Expected feedback for silent synthetic input in " + name);
          observations.push({ lang, tab: name, touchHeight: Math.round(box.height), recorded: true, silenceFeedback: true });
        }
      }
    } finally {
      await tap(original === "en" ? "English" : "Tiếng Việt");
    }
    return { stage, observations };
  }
  if (stage === "voice") {
    const waitFor = async (predicate, label) => {
      for (let i = 0; i < 40; i++) {
        const value = predicate();
        if (value) return value;
        await new Promise((done) => setTimeout(done, 150));
      }
      throw new Error("Voice review control unavailable: " + label);
    };
    const button = (label) => [...document.querySelectorAll("button")].find((el) => el.textContent.trim() === label && !el.disabled);
    const sent = [];
    const originalFetch = window.fetch;
    const microphone = navigator.mediaDevices.getUserMedia;
    const originalProcessor = AudioContext.prototype.createScriptProcessor;
    const callbacks = [];
    const audio = new AudioContext();
    const stream = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(stream);
    tone.start();
    await audio.resume();
    window.fetch = (resource, options) => {
      const path = new URL(typeof resource === "string" ? resource : resource.url, location.href).pathname;
      if (path === "/api/v2/speech/transcribe") {
        return Promise.resolve(Response.json({ text: "sau" }));
      }
      if (path === "/api/v2/chat/turn") sent.push(JSON.parse(options.body));
      return originalFetch(resource, options);
    };
    navigator.mediaDevices.getUserMedia = async () => stream.stream.clone();
    AudioContext.prototype.createScriptProcessor = function (length, ...args) {
      const node = originalProcessor.call(this, length, ...args);
      const samples = new Float32Array(length).fill(0.1);
      callbacks.push(setInterval(() => {
        if (this.state === "running") node.onaudioprocess?.({ inputBuffer: { getChannelData: () => samples } });
      }, 100));
      return node;
    };
    try {
      (await waitFor(() => button("Nói chuyện"), "Nói chuyện")).click();
      if (document.querySelector(".v2-chat-composer input")) {
        throw new Error("Text chatbot composer should not be rendered for 3+ children.");
      }
      (await waitFor(() => button("Bắt đầu nói"), "Bắt đầu nói")).click();
      const finish = await waitFor(() => button("Gửi câu nói"), "Gửi câu nói");
      await new Promise((done) => setTimeout(done, 1100));
      finish.click();
      await waitFor(() => sent.length === 1, "spoken voice turn");
      if (!sent[0].audio || typeof sent[0].text !== "string" || !sent[0].text.trim()) {
        throw new Error("VoiceBot did not send spoken audio and STT text.");
      }
      await waitFor(() => button("Nghe giọng của con"), "Nghe giọng của con");
      return { voice_first: true, no_text_composer: true, audio_sent: true, microphone: "synthetic" };
    } finally {
      window.fetch = originalFetch;
      navigator.mediaDevices.getUserMedia = microphone;
      AudioContext.prototype.createScriptProcessor = originalProcessor;
      callbacks.forEach(clearInterval);
      await audio.close();
    }
  }
  const seed = stage === "seed";
  const account = { name: "EVE synthetic QA", email: "eve-upgrade-37@example.test", password: "synthetic-upgrade-37" };
  const fixture = { name: "QA nâng cấp EVE", pin: "373737", card: "Thẻ QA nâng cấp", schedule: "Lịch QA nâng cấp" };
  const post = (path, data, token) => fetch(path, { method: "POST", body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", ...(token ? { "X-Eve-Parent": token } : {}) } });
  const requireOK = async (response) => {
    if (!response.ok) throw new Error(new URL(response.url).pathname + " HTTP " + response.status + " " + await response.text());
    return response.json();
  };
  if (seed) {
    const response = await post("/api/auth/register", account);
    if (response.status !== 201 && response.status !== 409) await requireOK(response);
  }
  await requireOK(await post("/api/auth/login", account));
  const day = "2026-12-08";
  const state = () => fetch("/api/v2/state?day=" + day).then(requireOK);
  let current = await state();
  if (seed && current.name === null) {
    await requireOK(await post("/api/v2/setup", { name: fixture.name, pin: fixture.pin, confirmation: fixture.pin }));
    current = await state();
  }
  if (current.name !== fixture.name) throw new Error("The profile is not the synthetic upgrade fixture.");
  const { token } = await requireOK(await post("/api/v2/unlock", { pin: fixture.pin }));
  const parent = () => fetch("/api/v2/parent/state?day=" + day, { headers: { "X-Eve-Parent": token } }).then(requireOK);
  if (seed) {
    if (!current.cards.some((card) => card.vi === fixture.card)) {
      await requireOK(await post("/api/v2/parent/card",
        { operation: "save", vi: fixture.card, en: "Upgrade card", category: "activity", kind: "noun" }, token));
    }
    if (!current.schedule.some((item) => item.vi === fixture.schedule)) {
      await requireOK(await post("/api/v2/parent/schedule",
        { operation: "save", vi: fixture.schedule, en: "Upgrade schedule", cardId: "water" }, token));
    }
    await requireOK(await post("/api/v2/parent/privacy", { history: true, ai: false }, token));
    await requireOK(await post("/api/v2/event",
      { id: "0ba37e00-0000-4000-8000-000000000001", day, kind: "aac", cardIds: ["want", "water"] }));
  }
  current = await state();
  const { history, days } = await parent();
  if (!current.cards.some((card) => card.vi === fixture.card)
      || !current.schedule.some((item) => item.vi === fixture.schedule) || !history || !days[day]?.aac) {
    throw new Error("Missing card, schedule, opt-in or AAC event after the upgrade.");
  }
  if (stage === "profiles") {
    if (!current.profileId) throw new Error("Expected a 4.0 profile catalog.");
    const primary = current.profileId;
    const name = "Hồ sơ phụ QA";
    const call = (path, id, body, gate) => fetch("/api/v2/" + path, {
      method: body ? "POST" : "GET",
      headers: { "X-Eve-Profile": id, "Content-Type": "application/json", ...(gate ? { "X-Eve-Parent": gate } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const { id } = await call("profiles", primary, { operation: "create", name }, token).then(requireOK);
    await call("profiles", primary, { operation: "select", id }, token).then(requireOK);
    const second = await call("state?day=" + day, id).then(requireOK);
    if (second.name !== name || second.cards.length || second.schedule.some((item) => item.vi === fixture.schedule)) {
      throw new Error("Primary data entered the new profile.");
    }
    const expired = await call("parent/state?day=" + day, primary, undefined, token);
    if (expired.status !== 403) throw new Error("The old parent gate remained unlocked.");
    const { token: secondGate } = await call("unlock", id, { pin: fixture.pin }).then(requireOK);
    const secondHistory = await call("chat/parent", id, undefined, secondGate).then(requireOK);
    if (secondHistory.turns.length) throw new Error("The new profile has conversation history.");
    await call("parent/card", id, { operation: "save", vi: "Thẻ ảnh QA riêng", en: "Private QA card",
      category: "food", kind: "noun", photo: "data:image/jpeg;base64,/9j/4P/Z" }, secondGate).then(requireOK);
    await call("profiles", id, { operation: "rename", id, name: name + " 4.0" }, secondGate).then(requireOK);
    await call("profiles", id, { operation: "select", id: primary }, secondGate).then(requireOK);
    const recovered = await call("state?day=" + day, primary).then(requireOK);
    if (!recovered.cards.some((card) => card.vi === fixture.card)
      || recovered.cards.some((card) => card.vi === "Thẻ ảnh QA riêng")) throw new Error("Photo card crossed profiles.");
    const { token: primaryGate } = await call("unlock", primary, { pin: fixture.pin }).then(requireOK);
    await call("profiles", primary, { operation: "delete", id, confirmation: name + " 4.0" }, primaryGate).then(requireOK);
    if ((await call("state?day=" + day, id)).status !== 404) throw new Error("Deleted profile is reachable.");
    return { stage, original_preserved: true, isolated_photo_schedule_and_conversation: true,
      prior_gate_locked: true, create_rename_switch_delete: true };
  }
  if (!seed) {
    const answer = await requireOK(await post("/api/v2/chat/turn", {
      id: crypto.randomUUID(), sessionId: crypto.randomUUID(), locale: "vi", text: "Tại sao trời có mưa?", history: [],
    }));
    if (!answer.text.startsWith("Khi giọt nước trong mây đủ lớn")) throw new Error("The offline knowledge entry was not reached.");
  }
  return { stage, profile: true, card: true, schedule: true, consent: true, aac_events: days[day].aac, offline_knowledge: !seed };
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";

test("prewarm never defers a card tap or interrupts a newer AAC sentence", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  globalThis.window = { location: { search: "" } };
  try {
    const { EveAudioAccessibilityManager } = await vite.ssrLoadModule("/src/audioAccessibility.ts");
    const played = [];
    let finishWarmup;
    let finishSentence;
    const audio = {
      prewarm: () => new Promise((resolve) => { finishWarmup = resolve; }),
      stop() {},
      play(parts) {
        played.push(parts.map((part) => part.text));
        return new Promise((resolve) => { finishSentence = resolve; });
      },
    };
    const manager = new EveAudioAccessibilityManager(audio);
    const warming = manager.prewarm();
    manager.speak([{ text: "Nước", clip: "water" }], { kind: "card" });
    const firstTap = played.length;
    finishSentence?.();
    manager.speak([{ text: "Con muốn" }, { text: "nước", clip: "water" }], { kind: "aac_sentence" });
    finishWarmup();
    await warming;
    assert.equal(firstTap, 1);
    assert.deepEqual(played, [["Nước"], ["Con muốn", "nước"]]);
    finishSentence?.();
  } finally {
    await vite.close();
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";

test("a canceled recording cannot settle the next microphone capture", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  const document = new EventTarget();
  let captureId;
  globalThis.document = document;
  globalThis.window = {
    location: {search: ""}, setTimeout, clearTimeout, __EVE_ANDROID_TOKEN__: "test",
    EveAndroidBridge: {
      getMicStatus: () => '{"permission":"granted","granted":true}',
      startRecording(_token, _ms, requestId) {
        captureId = requestId;
        return '{"ok":true}';
      },
      stopRecording: () => true,
      cancelRecording: () => true,
    },
  };
  try {
    const { startMicrophone } = await vite.ssrLoadModule("/src/deviceAudio.ts");
    const first = new AbortController();
    await startMicrophone(first.signal, () => {});
    const previousId = captureId;
    first.abort();

    const second = new AbortController();
    const current = await startMicrophone(second.signal, () => {});
    const pending = current.capture();
    document.dispatchEvent(new CustomEvent("eve-native-audio-error", {
      detail: { requestId: previousId, code: "canceled" },
    }));
    document.dispatchEvent(new CustomEvent("eve-native-audio-done", {
      detail: { requestId: captureId, wavBase64: "Ug==" },
    }));
    const blob = await pending;
    assert.equal(await blob.text(), "R");
    assert.notEqual(previousId, captureId);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    await vite.close();
  }
});

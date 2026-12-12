import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), {
    name: "eve-pwa",
    apply: "build",
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle).filter((file) => /\.(js|css)$/.test(file));
      const cards = readdirSync(path.join(frontendRoot, "public/cards"))
        .filter((file) => file.endsWith(".jpg")).map((file) => "cards/" + file);
      assets.push("index.html", "eve.webmanifest", "favicon.png", "eve-192.png", "eve-512.png",
        "voice/clips.json", "voice/vi.wav", "voice/en.wav", ...cards);
      const worker = readFileSync(path.join(frontendRoot, "src/eve-worker.js"), "utf8");
      const version = createHash("sha256").update(worker).update(assets.join("\n")).digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "eve-worker.js",
        source: `self.EVE_BUILD = ${JSON.stringify({ version, assets })};\n${worker}` });
    },
  }],
  resolve: {
    alias: {
      "@": path.resolve(frontendRoot, "src"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.PORT || 8443),
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.EVE_API_TARGET || "http://127.0.0.1:8787",
        changeOrigin: false,
      },
    },
  },
});

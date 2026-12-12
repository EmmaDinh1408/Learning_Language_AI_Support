import { makeContentStudioHandler } from "./handler.mjs";

function defaultKey(name: string, prefix: string, legacyName: string): string | undefined {
  const raw = Deno.env.get(name);
  if (raw) {
    try {
      const key = JSON.parse(raw)?.default;
      if (typeof key === "string" && key.startsWith(prefix)) return key;
    } catch {
      // Fallback to legacy anon key
    }
  }
  return Deno.env.get(legacyName);
}

// Unified 7-secret Supabase AI configuration (EVE 4.2.2 Milestone C+)
// Compatible directly with: AI_API_KEY, EVE_AI_PROVIDER, EVE_AI_MODEL, EVE_AI_BASE_URL,
// EVE_AI_FALLBACK_MODEL, EVE_AI_SECONDARY_FALLBACK_MODEL, EVE_AI_ADVANCED_MODEL.
const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = defaultKey("SUPABASE_SECRET_KEYS", "sb_secret_", "SUPABASE_SERVICE_ROLE_KEY");
const handler = makeContentStudioHandler({
  url,
  async checkQuota(owner: string) {
    if (!serviceKey) throw new Error("Quota service unavailable");
    const response = await fetch(url + "/rest/v1/rpc/eve_adult_demo_access", {
      method: "POST",
      headers: {
        apikey: serviceKey,
        ...(!serviceKey.startsWith("sb_secret_") && { Authorization: "Bearer " + serviceKey }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ account: owner, reserve: true }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error("Quota service unavailable");
    return await response.json() === "ok";
  },
  anonKey: defaultKey("SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_", "SUPABASE_ANON_KEY") ?? "",
  // 7 canonical Supabase Secrets
  AI_API_KEY: Deno.env.get("AI_API_KEY") ?? "",
  EVE_AI_API_KEY: Deno.env.get("EVE_AI_API_KEY") ?? "",
  EVE_AI_PROVIDER: Deno.env.get("EVE_AI_PROVIDER") ?? "",
  EVE_AI_MODEL: Deno.env.get("EVE_AI_MODEL") ?? "",
  EVE_AI_BASE_URL: Deno.env.get("EVE_AI_BASE_URL") ?? "",
  EVE_AI_FALLBACK_MODEL: Deno.env.get("EVE_AI_FALLBACK_MODEL") ?? "",
  EVE_AI_SECONDARY_FALLBACK_MODEL: Deno.env.get("EVE_AI_SECONDARY_FALLBACK_MODEL") ?? "",
  EVE_AI_ADVANCED_MODEL: Deno.env.get("EVE_AI_ADVANCED_MODEL") ?? "",
  // Legacy aliases preserved for backward compatibility
  EVE_CONTENT_STUDIO_PROVIDER: Deno.env.get("EVE_CONTENT_STUDIO_PROVIDER") ?? "",
  GEMINI_API_KEY: Deno.env.get("GEMINI_API_KEY") ?? "",
  EVE_CONTENT_STUDIO_GEMINI_MODEL: Deno.env.get("EVE_CONTENT_STUDIO_GEMINI_MODEL") ?? "",
  OPENAI_API_KEY: Deno.env.get("OPENAI_API_KEY") ?? "",
  EVE_CONTENT_STUDIO_OPENAI_MODEL: Deno.env.get("EVE_CONTENT_STUDIO_OPENAI_MODEL") ?? "",
});

Deno.serve(handler);

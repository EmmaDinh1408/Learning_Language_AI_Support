import { makeHandler } from "./handler.mjs";

function defaultKey(name: string, prefix: string, legacyName: string): string | undefined {
  const raw = Deno.env.get(name);
  if (raw) {
    try {
      const key = JSON.parse(raw)?.default;
      if (typeof key === "string" && key.startsWith(prefix)) return key;
    } catch {
      // Local and older projects can still use the legacy key.
    }
  }
  return Deno.env.get(legacyName);
}

const provider = Deno.env.get("EVE_AI_PROVIDER");

Deno.serve(makeHandler({
  url: Deno.env.get("SUPABASE_URL"),
  anonKey: defaultKey("SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_", "SUPABASE_ANON_KEY"),
  serviceKey: defaultKey("SUPABASE_SECRET_KEYS", "sb_secret_", "SUPABASE_SERVICE_ROLE_KEY"),
  provider,
  baseUrl: Deno.env.get("EVE_AI_BASE_URL"),
  apiKey: Deno.env.get("EVE_AI_API_KEY") ?? (provider?.trim() ? Deno.env.get("AI_API_KEY") : undefined),
  model: Deno.env.get("EVE_AI_MODEL"),
  fallbackModel: Deno.env.get("EVE_AI_FALLBACK_MODEL"),
  secondaryFallbackModel: Deno.env.get("EVE_AI_SECONDARY_FALLBACK_MODEL"),
  advancedModel: Deno.env.get("EVE_AI_ADVANCED_MODEL"),
  openaiModel: Deno.env.get("EVE_OPENAI_MODEL"),
  openaiKey: Deno.env.get("OPENAI_API_KEY"),
}));

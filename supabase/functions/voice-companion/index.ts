import { makeVoiceHandler } from "./handler.mjs";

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

// Unified 7-secret Supabase AI gateway for Voice Companion (EVE 4.2.2 Milestone C+)
// Compatible with AI_API_KEY, EVE_AI_PROVIDER, EVE_AI_MODEL, EVE_AI_BASE_URL,
// EVE_AI_FALLBACK_MODEL, EVE_AI_SECONDARY_FALLBACK_MODEL, EVE_AI_ADVANCED_MODEL.
Deno.serve(makeVoiceHandler({
  url: Deno.env.get("SUPABASE_URL"),
  anonKey: defaultKey("SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_", "SUPABASE_ANON_KEY"),
  serviceKey: defaultKey("SUPABASE_SECRET_KEYS", "sb_secret_", "SUPABASE_SERVICE_ROLE_KEY"),
  provider: Deno.env.get("EVE_AI_PROVIDER") ?? "gemini",
  enabled: Deno.env.get("EVE_DEMO_AI_ENABLED") ?? "true",
  apiKey: Deno.env.get("EVE_AI_API_KEY") ?? Deno.env.get("AI_API_KEY"),
  apiUrl: Deno.env.get("EVE_AI_BASE_URL"),
  baseUrl: Deno.env.get("EVE_AI_BASE_URL"),
  model: Deno.env.get("EVE_AI_MODEL") ?? "gemini-3.5-flash-lite",
  fallbackModel: Deno.env.get("EVE_AI_FALLBACK_MODEL") ?? "gemini-3.1-flash-lite",
  secondaryFallbackModel: Deno.env.get("EVE_AI_SECONDARY_FALLBACK_MODEL"),
  advancedModel: Deno.env.get("EVE_AI_ADVANCED_MODEL"),
  timeoutMs: Deno.env.get("EVE_AI_TIMEOUT_MS") ?? "10000",
  maxTokens: Deno.env.get("EVE_AI_MAX_TOKENS") ?? "256",
  maxAttempts: Deno.env.get("EVE_AI_MAX_ATTEMPTS") ?? "1",
}));

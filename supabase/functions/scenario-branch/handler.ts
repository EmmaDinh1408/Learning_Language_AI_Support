export const branches = new Map<string, readonly string[]>([
  ["breakfast/milk", ["milk_followup", "milk_confirm"]],
  ["breakfast/water", ["water_followup", "water_confirm"]],
  ["play/draw", ["draw_followup", "draw_confirm"]],
  ["play/read", ["read_followup", "read_confirm"]],
  ["feelings/happy", ["happy_followup", "happy_confirm"]],
  ["feelings/sad", ["sad_followup", "sad_confirm"]],
]);

const reply = (status: number, data: object) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function chooseBranch(
  request: Request,
  env: (name: string) => string | undefined,
  send: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== "POST") return reply(405, { error: "Method not allowed." });
  const auth = request.headers.get("Authorization");
  if (!auth || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(auth)) {
    return reply(401, { error: "A valid user session is required." });
  }
  const url = env("SUPABASE_URL");
  const service = env("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = env("GEMINI_API_KEY");
  const model = env("EVE_GEMINI_MODEL");
  if (!url || !service || !apiKey || !model || !/^[a-z0-9.-]+$/i.test(model)) {
    return reply(503, { error: "Scenario service is unavailable." });
  }

  let input: unknown;
  try {
    const body = await request.text();
    if (body.length > 1024) return reply(422, { error: "Invalid scenario request." });
    input = JSON.parse(body);
  } catch {
    return reply(422, { error: "Invalid scenario request." });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return reply(422, { error: "Invalid scenario request." });
  const { scenarioId, turnId, optionId, locale } = input as Record<string, unknown>;
  const known = typeof scenarioId === "string" && typeof optionId === "string"
    && branches.get(`${scenarioId}/${optionId}`);
  if (!known || turnId !== "start" || (locale !== "vi" && locale !== "en")
      || Object.keys(input).length !== 4) {
    return reply(422, { error: "Invalid scenario request." });
  }
  const signal = AbortSignal.timeout(2400);
  try {
    const account = await send(`${url}/auth/v1/user`, { headers: { apikey: service, Authorization: auth }, signal });
    if (account.status === 401 || account.status === 403) return reply(401, { error: "Session expired." });
    if (!account.ok) return reply(503, { error: "Authentication service is unavailable." });
    const subject = (await account.json()).id;
    if (typeof subject !== "string" || !/^[0-9a-f-]{36}$/i.test(subject)) return reply(401, { error: "Session expired." });
    const slot = await send(`${url}/rest/v1/rpc/eve_take_scenario_slot`, {
      method: "POST", signal,
      headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_subject: subject }),
    });
    if (!slot.ok) return reply(503, { error: "Rate limiter is unavailable." });
    if (await slot.json() !== true) return reply(429, { error: "Too many scenario turns." });
    const gemini = await send(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", signal,
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "Choose one allowed branch identifier for this scenario turn." }] },
        contents: [{ parts: [{ text: JSON.stringify({ scenarioId, turnId, optionId, locale, allowedBranchIds: known }) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object", properties: { branchId: { type: "string", enum: known } }, required: ["branchId"],
          },
        },
      }),
    });
    if (!gemini.ok) return reply(503, { error: "Scenario service is unavailable." });
    const result = await gemini.json();
    const text = result.candidates?.[0]?.content?.parts?.find((part: { text?: string; thought?: boolean }) => !part.thought && typeof part.text === "string")?.text;
    const chosen = typeof text === "string" ? JSON.parse(text) : null;
    if (!chosen || Object.keys(chosen).length !== 1 || !known.includes(chosen.branchId)) {
      return reply(422, { error: "No valid branch returned." });
    }
    return reply(200, { branchId: chosen.branchId });
  } catch {
    return reply(503, { error: "Scenario service is unavailable." });
  }
}

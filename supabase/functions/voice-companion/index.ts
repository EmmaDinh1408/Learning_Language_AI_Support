Deno.serve(() => Response.json({ error: "Cloud child conversation is disabled." }, {
  status: 410,
  headers: { "Cache-Control": "no-store" },
}));

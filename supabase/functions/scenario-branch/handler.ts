export function chooseBranch() {
  return Response.json({ error: "Cloud scenario generation is disabled." }, {
    status: 410,
    headers: { "Cache-Control": "no-store" },
  });
}

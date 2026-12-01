export function GET() {
  return Response.json({ ok: true, route: "/api/ask", retired: true });
}

export function POST() {
  return Response.json({ error: "Open Ask Nova in the app." }, { status: 410 });
}

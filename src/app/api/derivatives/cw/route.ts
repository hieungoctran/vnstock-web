import { getWarrantQuotes } from "@/lib/derivatives";

export const dynamic = "force-dynamic";

// GET /api/derivatives/cw?u=FPT -> covered warrants on FPT with prices
export async function GET(req: Request) {
  const u = (new URL(req.url).searchParams.get("u") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(u)) return Response.json({ error: "bad request" }, { status: 400 });
  const rows = await getWarrantQuotes(u).catch(() => null);
  if (!rows) return Response.json({ error: "upstream error" }, { status: 502 });
  return Response.json({ rows, fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}

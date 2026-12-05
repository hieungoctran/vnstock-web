import { getUsChartBars, getUsStock, usMarketOpenNow, type UsTimeframe } from "@/lib/us";

export const dynamic = "force-dynamic";
const TF = new Set(["1m", "15m", "1h", "D"]);

// GET /api/us/bars/AAPL?tf=1m|15m|1h|D -> { bars, live, fetchedAt }
export async function GET(req: Request, ctx: { params: Promise<{ sym: string }> }) {
  const sym = decodeURIComponent((await ctx.params).sym).toUpperCase();
  const tf = new URL(req.url).searchParams.get("tf") ?? "D";
  if (!getUsStock(sym) || !TF.has(tf)) return Response.json({ error: "bad request" }, { status: 400 });
  const bars = await getUsChartBars(sym, tf as UsTimeframe).catch(() => null);
  if (!bars) return Response.json({ error: "upstream error" }, { status: 502 });
  return Response.json({ bars, live: usMarketOpenNow(), fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}

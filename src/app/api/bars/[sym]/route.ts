import { isTimeframe, marketOpenNow } from "@/lib/market";
import { getChartBars } from "@/lib/providers";

export const dynamic = "force-dynamic";

// GET /api/bars/FPT?tf=1m|15m|1h|D -> { bars, live, fetchedAt }
export async function GET(req: Request, ctx: { params: Promise<{ sym: string }> }) {
  const sym = (await ctx.params).sym.toUpperCase();
  const tf = new URL(req.url).searchParams.get("tf") ?? "D";
  if (!/^[A-Z0-9]{3,10}$/.test(sym) || !isTimeframe(tf)) return Response.json({ error: "bad request" }, { status: 400 });
  const bars = await getChartBars(sym, tf).catch(() => null);
  if (!bars) return Response.json({ error: "upstream error" }, { status: 502 });
  return Response.json({ bars, live: marketOpenNow(), fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}

import { analyze } from "@/lib/analyze";
import { getStockBundle } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ ma: string }> }) {
  const { ma } = await ctx.params;
  const b = await getStockBundle(ma.toUpperCase());
  if (!b) return Response.json({ error: "Không tìm thấy mã" }, { status: 404 });
  return Response.json({ ...b, analysis: analyze(b, { backtest: true }) });
}

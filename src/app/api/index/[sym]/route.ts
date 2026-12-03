import { getBars } from "@/lib/providers";

export const dynamic = "force-dynamic";
const ALLOWED = ["VNINDEX", "HNX", "UPCOM", "VN30"];

export async function GET(_req: Request, ctx: { params: Promise<{ sym: string }> }) {
  const { sym } = await ctx.params;
  if (!ALLOWED.includes(sym)) return Response.json({ error: "not allowed" }, { status: 400 });
  return Response.json((await getBars(sym, 1)).slice(-120));
}

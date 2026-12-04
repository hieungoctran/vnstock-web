// Daily gold / bitcoin / oil analysis.
// GET: the current one. POST: replace it; needs "Authorization: Bearer <ANALYSIS_TOKEN>" (the daily research task).
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { checkAnalysis, getAnalysis, saveAnalysis, type Analysis } from "@/lib/commodities";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: NextRequest): boolean {
  const token = process.env.ANALYSIS_TOKEN?.trim();
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  return !!token && !!given && timingSafeEqual(digest(token), digest(given));
}

export async function GET() {
  return NextResponse.json(getAnalysis());
}

export async function POST(req: NextRequest) {
  if (!process.env.ANALYSIS_TOKEN?.trim()) return NextResponse.json({ error: "ANALYSIS_TOKEN chưa được cấu hình trên máy chủ" }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: "sai token" }, { status: 401 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON lỗi" }, { status: 400 }); }
  const errors = checkAnalysis(body);
  if (errors.length) return NextResponse.json({ error: "phân tích không hợp lệ", errors }, { status: 422 });
  const a = body as Analysis;
  saveAnalysis(a);
  return NextResponse.json({ ok: true, asOf: a.asOf });
}

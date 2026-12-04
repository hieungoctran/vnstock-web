// Gold / bitcoin / oil desk for the page's periodic refresh.
import { NextResponse } from "next/server";
import { getAnalysis, getDesk } from "@/lib/commodities";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ desk: await getDesk(), analysis: getAnalysis() });
}

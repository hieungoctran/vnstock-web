// Live prices for the gold / bitcoin / oil page, polled every ~20 s while it is open.
import { NextResponse } from "next/server";
import { getQuotes } from "@/lib/commodities";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ quotes: await getQuotes(), fetchedAt: Date.now() }, { headers: { "cache-control": "no-store" } });
}

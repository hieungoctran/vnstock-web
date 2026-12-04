import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { deleteSession } from "@/lib/users";

export async function POST(req: NextRequest) {
  const t = req.cookies.get(SESSION_COOKIE)?.value;
  if (t) deleteSession(t);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

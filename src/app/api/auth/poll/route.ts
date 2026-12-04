// Polled by the sign-in page: becomes "ok" (and sets the session cookie) once the user confirms in Telegram.
import { NextResponse, type NextRequest } from "next/server";
import { LOGIN_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE, setCookie } from "@/lib/auth";
import { claimLogin } from "@/lib/users";

export async function GET(req: NextRequest) {
  const nonce = req.cookies.get(LOGIN_COOKIE)?.value;
  if (!nonce) return NextResponse.json({ status: "expired" });
  const r = claimLogin(nonce);
  const res = NextResponse.json({ status: r.status });
  if (r.status === "ok") {
    setCookie(res, req, SESSION_COOKIE, r.token, SESSION_MAX_AGE);
    res.cookies.delete(LOGIN_COOKIE);
  }
  return res;
}

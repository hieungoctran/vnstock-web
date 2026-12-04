// Start "Sign in with Google": remember state, PKCE verifier and where to return, then go to Google.
import { NextResponse, type NextRequest } from "next/server";
import { setCookie } from "@/lib/auth";
import { authUrl, googleEnabled, newFlow, publicOrigin, safeNext } from "@/lib/google";

const OAUTH_COOKIE = "vsl_oauth";

export async function GET(req: NextRequest) {
  if (!googleEnabled()) return NextResponse.redirect(`${publicOrigin(req)}/dang-nhap?error=config`);
  const { state, verifier, challenge } = newFlow();
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const res = NextResponse.redirect(authUrl(req, state, challenge));
  setCookie(res, req, OAUTH_COOKIE, JSON.stringify({ state, verifier, next }), 600);
  return res;
}

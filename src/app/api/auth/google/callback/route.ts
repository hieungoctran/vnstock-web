// Google sends the user back here with ?code&state. Check state, get the identity, start a session.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, setCookie } from "@/lib/auth";
import { exchangeCode, publicOrigin, safeNext } from "@/lib/google";
import { createSession, upsertGoogleUser } from "@/lib/users";

const OAUTH_COOKIE = "vsl_oauth";

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const fail = (why: string) => {
    const res = NextResponse.redirect(`${origin}/dang-nhap?error=${why}`);
    res.cookies.delete(OAUTH_COOKIE);
    return res;
  };
  let flow: { state?: string; verifier?: string; next?: string } = {};
  try { flow = JSON.parse(req.cookies.get(OAUTH_COOKIE)?.value ?? "{}"); } catch { /* treated as missing */ }
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return fail("denied"); // the user cancelled on Google's page
  const code = q.get("code");
  if (!code || !flow.state || !flow.verifier || q.get("state") !== flow.state) return fail("state");
  try {
    const profile = await exchangeCode(req, code, flow.verifier);
    const user = upsertGoogleUser(profile);
    const res = NextResponse.redirect(`${origin}${safeNext(flow.next)}`);
    setCookie(res, req, SESSION_COOKIE, createSession(user.id), SESSION_MAX_AGE);
    res.cookies.delete(OAUTH_COOKIE);
    return res;
  } catch (e) {
    console.error("[auth] google", e);
    return fail("google");
  }
}

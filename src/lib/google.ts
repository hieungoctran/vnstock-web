// "Sign in with Google": OAuth 2.0 authorization code flow with PKCE and a state cookie.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (Google Cloud console → APIs & Services → Credentials →
// OAuth client ID, type "Web application"), with <site>/api/auth/google/callback as an authorized redirect URI.
import crypto from "node:crypto";
import type { NextRequest } from "next/server";

const env = (k: string) => process.env[k]?.trim() || undefined;
const clientId = () => env("GOOGLE_CLIENT_ID")!;
const clientSecret = () => env("GOOGLE_CLIENT_SECRET")!;
export const googleEnabled = () => !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));

/** The site's public origin as the browser sees it (behind Railway's proxy too). */
export function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0] ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}
export const redirectUri = (req: NextRequest) => `${publicOrigin(req)}/api/auth/google/callback`;

/** Only same-site paths, so a redirect after sign-in cannot leave the site. */
export const safeNext = (n: unknown, fallback = "/theo-doi") =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback;

export function newFlow() {
  const state = crypto.randomBytes(18).toString("base64url");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { state, verifier, challenge };
}

export function authUrl(req: NextRequest, state: string, challenge: string): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return u.toString();
}

export interface GoogleProfile { sub: string; email: string; name?: string }

/**
 * Trade the authorization code for the user's identity. The ID token comes straight from Google's token
 * endpoint over TLS, so its claims are checked without verifying the signature (as Google's docs allow).
 */
export async function exchangeCode(req: NextRequest, code: string, verifier: string): Promise<GoogleProfile> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri(req),
      client_id: clientId(), client_secret: clientSecret(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !j.id_token) throw new Error(`token exchange failed: ${j.error ?? res.status}`);
  return checkIdToken(j.id_token, clientId());
}

export function checkIdToken(idToken: string, clientId: string, now = Date.now()): GoogleProfile {
  const c = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as {
    iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean | string; name?: string;
  };
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new Error("bad issuer");
  if (c.aud !== clientId) throw new Error("bad audience");
  if (!c.exp || c.exp * 1000 < now) throw new Error("expired");
  if (!c.sub || !c.email || !(c.email_verified === true || c.email_verified === "true")) throw new Error("email not verified");
  return { sub: c.sub, email: c.email.toLowerCase(), name: c.name };
}

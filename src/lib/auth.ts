// Session cookie helpers for server components and route handlers.
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { getUserBySession, SESSION_DAYS, type User } from "./users";

export const SESSION_COOKIE = "vsl_session";
export const LOGIN_COOKIE = "vsl_login";

export async function currentUser(): Promise<User | undefined> {
  return getUserBySession((await cookies()).get(SESSION_COOKIE)?.value);
}

export const userFromRequest = (req: NextRequest) => getUserBySession(req.cookies.get(SESSION_COOKIE)?.value);

const secure = (req: NextRequest) =>
  req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";

export function setCookie(res: NextResponse, req: NextRequest, name: string, value: string, maxAgeSec: number) {
  res.cookies.set(name, value, { httpOnly: true, sameSite: "lax", secure: secure(req), path: "/", maxAge: maxAgeSec });
}

export const SESSION_MAX_AGE = SESSION_DAYS * 86400;

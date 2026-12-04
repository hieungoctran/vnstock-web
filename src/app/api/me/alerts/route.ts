// Turn Telegram alerts on or off: POST {on: boolean}.
import { NextResponse, type NextRequest } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { setAlerts } from "@/lib/users";

export async function POST(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 });
  const { on } = (await req.json().catch(() => ({}))) as { on?: unknown };
  setAlerts(u.id, on === true);
  return NextResponse.json({ on: on === true });
}

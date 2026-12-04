// Turn an alert channel on or off: POST {channel: "email" | "tg", on: boolean}.
import { NextResponse, type NextRequest } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { setChannel } from "@/lib/users";

export async function POST(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 });
  const { channel, on } = (await req.json().catch(() => ({}))) as { channel?: unknown; on?: unknown };
  if (channel !== "email" && channel !== "tg") return NextResponse.json({ error: "Kênh không hợp lệ" }, { status: 400 });
  setChannel(u.id, channel, on === true);
  return NextResponse.json({ channel, on: on === true });
}

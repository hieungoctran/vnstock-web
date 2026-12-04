// POST: a one-time t.me link that attaches the user's Telegram to their account. DELETE: unlink.
import { NextResponse, type NextRequest } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { botEnabled, botUsername } from "@/lib/telegram";
import { createTelegramLink, unlinkTelegram } from "@/lib/users";

export async function POST(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 });
  if (!botEnabled()) return NextResponse.json({ error: "Telegram chưa được cấu hình trên máy chủ." }, { status: 503 });
  try {
    return NextResponse.json({ link: `https://t.me/${await botUsername()}?start=link_${createTelegramLink(u.id)}` });
  } catch {
    return NextResponse.json({ error: "Không kết nối được Telegram, thử lại sau." }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 });
  unlinkTelegram(u.id);
  return NextResponse.json({ ok: true });
}

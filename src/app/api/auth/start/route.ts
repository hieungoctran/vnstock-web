// Start a Telegram sign-in: returns the bot link and the code the user checks in the bot.
import { NextResponse, type NextRequest } from "next/server";
import { LOGIN_COOKIE, setCookie } from "@/lib/auth";
import { botEnabled, botUsername } from "@/lib/telegram";
import { createLoginRequest } from "@/lib/users";

export async function POST(req: NextRequest) {
  if (!botEnabled()) return NextResponse.json({ error: "Đăng nhập chưa được cấu hình trên máy chủ." }, { status: 503 });
  let bot: string;
  try {
    bot = await botUsername();
  } catch {
    return NextResponse.json({ error: "Không kết nối được Telegram, thử lại sau." }, { status: 502 });
  }
  const { nonce, code } = createLoginRequest();
  const res = NextResponse.json({ code, link: `https://t.me/${bot}?start=login_${nonce}` });
  setCookie(res, req, LOGIN_COOKIE, nonce, 600);
  return res;
}

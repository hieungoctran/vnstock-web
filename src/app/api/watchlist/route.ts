// The signed-in user's watchlist. POST {code} adds, DELETE ?code= removes.
import { NextResponse, type NextRequest } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { getStockList } from "@/lib/providers";
import { getUsStock } from "@/lib/us";
import { addWatch, listWatch, removeWatch, watchLimit } from "@/lib/users";
import { isUsKey, keyCode, validKey } from "@/lib/watchKey";

const unauthorized = () => NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 });
const limitOf = (n: number) => (Number.isFinite(n) ? n : null);

export async function GET(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return unauthorized();
  return NextResponse.json({ codes: listWatch(u.id), limit: limitOf(watchLimit(u)) });
}

export async function POST(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  const code = String(body.code ?? "").trim().toUpperCase();
  const known = isUsKey(code) ? !!getUsStock(keyCode(code)) : (await getStockList()).some((s) => s.code === code);
  if (!validKey(code) || !known)
    return NextResponse.json({ error: "Không tìm thấy mã này" }, { status: 400 });
  const r = addWatch(u, code);
  if (r === "limit")
    return NextResponse.json({ error: `Gói miễn phí theo dõi tối đa ${watchLimit(u)} mã. Bỏ bớt một mã hoặc nâng cấp Premium.`, limit: true }, { status: 403 });
  return NextResponse.json({ result: r, codes: listWatch(u.id) });
}

export async function DELETE(req: NextRequest) {
  const u = userFromRequest(req);
  if (!u) return unauthorized();
  removeWatch(u.id, (req.nextUrl.searchParams.get("code") ?? "").toUpperCase());
  return NextResponse.json({ codes: listWatch(u.id) });
}

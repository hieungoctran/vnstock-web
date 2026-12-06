// Admin: manage the YouTube channels behind "Nhận định YouTuber". Only emails in ADMIN_EMAILS.
import { NextResponse, type NextRequest } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { isAdmin } from "@/lib/users";
import { addChannel, removeChannel, resummarize, setChannelEnabled, ytTick } from "@/lib/youtube";

export const dynamic = "force-dynamic";

type Body = { action?: string; input?: string; id?: string; on?: boolean; fresh?: boolean };

export async function POST(req: NextRequest) {
  if (!isAdmin(userFromRequest(req))) return NextResponse.json({ error: "Chỉ quản trị viên" }, { status: 403 });
  let b: Body;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "JSON lỗi" }, { status: 400 }); }
  try {
    switch (b.action) {
      case "add": {
        if (!b.input?.trim()) return NextResponse.json({ error: "Thiếu link kênh" }, { status: 400 });
        const c = await addChannel(b.input);
        ytTick((m) => console.log("[youtube]", m)).catch((e) => console.warn("[youtube]", e.message)); // read its feed now
        return NextResponse.json({ ok: true, channel: c });
      }
      case "toggle":
        if (!b.id) break;
        setChannelEnabled(b.id, !!b.on);
        return NextResponse.json({ ok: true });
      case "remove":
        if (!b.id) break;
        removeChannel(b.id);
        return NextResponse.json({ ok: true });
      case "resummarize":
        if (!b.id) break;
        resummarize(b.id, !!b.fresh);
        ytTick((m) => console.log("[youtube]", m)).catch((e) => console.warn("[youtube]", e.message));
        return NextResponse.json({ ok: true });
      case "run":
        ytTick((m) => console.log("[youtube]", m)).catch((e) => console.warn("[youtube]", e.message));
        return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}

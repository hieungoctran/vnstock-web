"use client";
// "Theo dõi" page: where alerts go (email, Telegram) and linking the Telegram bot.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export default function AlertChannels({ email, emailOn, mailReady, tgLinked, tgUsername, tgOn, botReady }: {
  email: string | null; emailOn: boolean; mailReady: boolean;
  tgLinked: boolean; tgUsername: string | null; tgOn: boolean; botReady: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);

  // after opening the bot, refresh until the link shows up (up to 3 minutes)
  useEffect(() => {
    if (!waiting || tgLinked) { setWaiting(false); return; }
    const t = setInterval(() => router.refresh(), 3000);
    const stop = setTimeout(() => setWaiting(false), 180_000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [waiting, tgLinked, router]);

  const run = async (p: Promise<Response>) => {
    setBusy(true); setErr(null);
    const r = await p.catch(() => null);
    if (!r?.ok) setErr((await r?.json().catch(() => null))?.error ?? "Có lỗi, thử lại.");
    setBusy(false);
    router.refresh();
    return r;
  };

  const connect = async () => {
    // open the tab first (inside the click) so pop-up blockers allow it, then point it at the bot
    const w = window.open("", "_blank");
    const r = await run(fetch("/api/telegram/link", { method: "POST" }));
    const j = r?.ok ? await r.json() : null;
    if (j?.link) {
      if (w) w.location.href = j.link; else window.location.href = j.link;
      setWaiting(true);
    } else w?.close();
  };

  const row = "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line/70 bg-panel-2/40 px-3 py-2.5";
  return (
    <div className="space-y-2">
      <div className={row}>
        <span className="w-20 text-sm font-medium">Email</span>
        <span className="min-w-0 flex-1 truncate text-sm text-mute">{email ?? "—"}</span>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-mute">
          <input type="checkbox" checked={emailOn} disabled={busy} className="h-4 w-4 accent-[var(--color-accent)]"
            onChange={(e) => run(post("/api/me/alerts", { channel: "email", on: e.target.checked }))} />
          Nhận cảnh báo
        </label>
        {!mailReady && <span className="w-full text-xs text-ref">Máy chủ chưa cấu hình gửi email, cảnh báo sẽ gửi khi được bật.</span>}
      </div>
      <div className={row}>
        <span className="w-20 text-sm font-medium">Telegram</span>
        {tgLinked ? (
          <>
            <span className="min-w-0 flex-1 truncate text-sm text-mute">Đã kết nối{tgUsername ? ` @${tgUsername}` : ""}</span>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-mute">
              <input type="checkbox" checked={tgOn} disabled={busy} className="h-4 w-4 accent-[var(--color-accent)]"
                onChange={(e) => run(post("/api/me/alerts", { channel: "tg", on: e.target.checked }))} />
              Nhận cảnh báo
            </label>
            <button onClick={() => run(fetch("/api/telegram/link", { method: "DELETE" }))} disabled={busy}
              className="rounded px-2 py-0.5 text-xs text-mute hover:bg-down/10 hover:text-down">Ngắt kết nối</button>
          </>
        ) : botReady ? (
          <>
            <span className="min-w-0 flex-1 text-sm text-mute">
              {waiting ? "Bấm Start / Bắt đầu trong Telegram, trang sẽ tự cập nhật…" : "Tuỳ chọn: nhận cảnh báo và quản lý danh sách ngay trong Telegram."}
            </span>
            <button onClick={connect} disabled={busy}
              className="rounded-lg bg-[#229ED9] px-3 py-1.5 text-sm font-medium text-white hover:brightness-110 disabled:opacity-60">
              Kết nối Telegram
            </button>
          </>
        ) : (
          <span className="flex-1 text-sm text-mute">Sắp có</span>
        )}
      </div>
      {err && <p className="text-sm text-down">{err}</p>}
    </div>
  );
}

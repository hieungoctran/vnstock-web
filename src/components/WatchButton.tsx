"use client";
// Stock page: add / remove the stock from the user's watchlist.
import Link from "next/link";
import { useState } from "react";
import { keyHref } from "@/lib/watchKey";

export default function WatchButton({ code, signedIn, watching }: { code: string; signedIn: boolean; watching: boolean }) {
  const [on, setOn] = useState(watching);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cls = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors";

  if (!signedIn)
    return (
      <Link href={`/dang-nhap?next=${keyHref(code)}`} className={`${cls} border-line text-mute hover:bg-panel-2 hover:text-ink`}>
        ☆ Theo dõi & nhận cảnh báo
      </Link>
    );

  const toggle = async () => {
    setBusy(true); setErr(null);
    const r = on
      ? await fetch(`/api/watchlist?code=${encodeURIComponent(code)}`, { method: "DELETE" })
      : await fetch("/api/watchlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setOn(!on); else setErr(j.error ?? "Có lỗi, thử lại.");
    setBusy(false);
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button onClick={toggle} disabled={busy} aria-pressed={on}
        className={`${cls} ${on ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:bg-panel-2 hover:text-ink"} disabled:opacity-60`}>
        {on ? "★ Đang theo dõi" : "☆ Theo dõi & nhận cảnh báo"}
      </button>
      {err && (
        <span className="max-w-72 text-xs text-down">
          {err} <Link href="/theo-doi" className="text-accent hover:underline">Quản lý danh sách →</Link>
        </span>
      )}
    </div>
  );
}

"use client";
// "Theo dõi" page controls: add / remove stocks, alerts on/off, sign out.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SignalBadge, tone, ZoneBadge } from "@/components/ui";
import { nf, pf } from "@/lib/format";

export interface WatchRow {
  code: string; company: string; close: number | null; changePct: number | null;
  zone: string | null; shortSignal: string | null; longSignal: string | null;
}

const json = (method: string, body?: unknown) => ({ method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

export default function WatchlistManager({ rows, limit, alertsOn }: { rows: WatchRow[]; limit: number | null; alertsOn: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const full = limit != null && rows.length >= limit;

  const run = async (p: Promise<Response>) => {
    setBusy(true); setErr(null);
    const r = await p.catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: "Không kết nối được máy chủ." };
    if (!r?.ok) setErr(j.error ?? "Có lỗi, thử lại.");
    setBusy(false);
    router.refresh();
    return r?.ok ?? false;
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c && (await run(fetch("/api/watchlist", json("POST", { code: c }))))) setCode("");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={add} className="flex gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Nhập mã, VD: FPT" maxLength={10} disabled={full}
            className="w-40 rounded-lg border border-line bg-panel-2 px-3 py-1.5 text-sm uppercase outline-none placeholder:normal-case placeholder:text-mute focus:border-accent/60 disabled:opacity-50" />
          <button disabled={busy || full || !code.trim()} className="rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-sm text-accent hover:bg-accent/25 disabled:opacity-50">
            Thêm
          </button>
        </form>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-mute">
          <input type="checkbox" checked={alertsOn} disabled={busy} onChange={(e) => run(fetch("/api/me/alerts", json("POST", { on: e.target.checked })))} className="h-4 w-4 accent-[var(--color-accent)]" />
          Nhận cảnh báo qua Telegram
        </label>
      </div>
      {err && <p className="text-sm text-down">{err}</p>}
      {full && <p className="text-xs text-mute">Đã dùng hết {limit} mã của gói miễn phí. Bỏ bớt một mã để thêm mã khác. Gói Premium (sắp có) theo dõi không giới hạn.</p>}

      {rows.length === 0 ? (
        <p className="py-4 text-sm text-mute">Chưa theo dõi mã nào. Nhập mã ở trên, hoặc bấm <b>☆ Theo dõi</b> trên trang của một cổ phiếu.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-[11px] text-mute">
              <tr className="border-b border-line">
                <th className="py-1.5 font-normal">Mã</th><th className="font-normal">Công ty</th>
                <th className="text-right font-normal">Giá</th><th className="text-right font-normal">+/−</th>
                <th className="pl-4 font-normal">Vùng giá</th><th className="font-normal">Ngắn hạn</th><th className="font-normal">Dài hạn</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className="group border-b border-line/50 last:border-0">
                  <td className="py-2"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="max-w-56 truncate pr-2 text-mute" title={r.company}>{r.company}</td>
                  <td className="num text-right">{nf(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.changePct ?? 0)}`}>{pf(r.changePct, 1, true)}</td>
                  <td className="pl-4">{r.zone ? <ZoneBadge zone={r.zone} size="sm" /> : <span className="text-mute">—</span>}</td>
                  <td>{r.shortSignal ? <SignalBadge signal={r.shortSignal} size="sm" /> : "—"}</td>
                  <td>{r.longSignal ? <SignalBadge signal={r.longSignal} size="sm" /> : "—"}</td>
                  <td className="text-right">
                    <button onClick={() => run(fetch(`/api/watchlist?code=${r.code}`, { method: "DELETE" }))} disabled={busy}
                      className="rounded px-2 py-0.5 text-xs text-mute hover:bg-down/10 hover:text-down" aria-label={`Bỏ theo dõi ${r.code}`}>
                      Bỏ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return (
    <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/"); router.refresh(); }}
      className="rounded-lg border border-line px-3 py-1 text-xs text-mute hover:bg-panel-2 hover:text-ink">
      Đăng xuất
    </button>
  );
}

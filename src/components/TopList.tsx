// Ranking card: the strongest BUY or SELL stocks of one horizon.
import Link from "next/link";
import type { ScoreRow } from "@/lib/cache";
import { nf, pf } from "@/lib/format";
import { shortCompany } from "@/lib/search";
import { tone } from "@/components/ui";

function TrendIcon({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {up ? <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></> : <><path d="M3 7l6 6 4-4 8 8" /><path d="M15 17h6v-6" /></>}
    </svg>
  );
}

export default function TopList({ horizon, note, signal, rows, k, names, scanning, hrefBase = "/co-phieu/", price = nf }: {
  horizon: string; note: string; signal: "BUY" | "SELL"; rows: ScoreRow[]; k: "short_score" | "long_score"; names: Map<string, string>; scanning: boolean;
  hrefBase?: string; price?: (x: number) => string;
}) {
  const buy = signal === "BUY";
  return (
    <section className={`min-w-0 rounded-xl border bg-panel-2/40 p-4 ${buy ? "border-up/25" : "border-down/25"}`}>
      <header className="mb-3 flex items-center justify-between gap-3 border-b border-line/60 pb-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-mute">{horizon} · {note}</div>
          <h4 className="mt-0.5 text-base font-semibold">
            <span className={buy ? "text-up" : "text-down"}>{signal}</span> mạnh nhất
          </h4>
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${buy ? "bg-up/15 text-up" : "bg-down/15 text-down"}`}>
          <TrendIcon up={buy} />
        </span>
      </header>
      {rows.length === 0 ? <p className="py-2 text-sm text-mute">{scanning ? "Đang quét, chưa có mã đủ điều kiện…" : "Không có mã nào."}</p> : (
        <table className="w-full table-fixed text-sm">
          <colgroup><col className="w-14 sm:w-12" /><col className="hidden sm:table-column" /><col /><col className="w-16" /><col className="w-12" /></colgroup>
          <thead className="text-left text-[11px] text-mute">
            <tr><th className="pb-1 font-normal">Mã</th><th className="hidden pb-1 font-normal sm:table-cell">Công ty</th><th className="pb-1 text-right font-normal">Giá</th><th className="pb-1 text-right font-normal">+/−</th><th className="pb-1 text-right font-normal">Điểm</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const full = names.get(r.code) || r.name;
              return (
                <tr key={r.code} className="group border-t border-line/60">
                  <td className="py-1.5"><Link href={`${hrefBase}${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="hidden truncate pr-2 text-mute sm:table-cell" title={full}>
                    <Link href={`${hrefBase}${r.code}`} className="group-hover:text-ink">{shortCompany(full)}</Link>
                  </td>
                  <td className="num text-right">{price(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.change_pct)}`}>{pf(r.change_pct, 1, true)}</td>
                  <td className={`num text-right font-semibold ${tone(r[k])}`}>{r[k] > 0 ? "+" : ""}{r[k]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

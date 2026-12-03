"use client";
// "Vùng tiềm năng hằng ngày": stocks in a confirmed bottom (buy zone) and near a top, in one table.
import Link from "next/link";
import { useState } from "react";
import { tone, ZoneBadge } from "@/components/ui";
import { nf, pf } from "@/lib/format";

export interface ZoneRow {
  code: string; company: string; close: number; changePct: number; zone: string; zoneScore: number;
  shortSignal: string; longScore: number;
}

const FILTERS = [
  { k: "ALL", label: "Tất cả" },
  { k: "BUY", label: "Vùng mua" },
  { k: "WATCH", label: "Gần đáy · chờ xác nhận" },
  { k: "TOP", label: "Gần đỉnh / vùng bán" },
] as const;
type Group = Exclude<(typeof FILTERS)[number]["k"], "ALL">;

const groupOf = (z: string): Group => (z === "BUY_ZONE" ? "BUY" : z === "NEAR_BOTTOM" ? "WATCH" : "TOP");
const TONE: Record<Group, string> = { BUY: "text-up", WATCH: "text-up/60", TOP: "text-down" };
const ACTION: Record<string, string> = {
  BUY_ZONE: "Cân nhắc mua",
  NEAR_BOTTOM: "Theo dõi, chưa mua",
  SELL_ZONE: "Cân nhắc chốt lời",
  NEAR_TOP: "Không mua đuổi",
};

const PAGE = 10;

export default function ZoneTable({ rows, scanning }: { rows: ZoneRow[]; scanning: boolean }) {
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("ALL");
  const counts: Record<string, number> = { ALL: rows.length, BUY: 0, WATCH: 0, TOP: 0 };
  for (const r of rows) counts[groupOf(r.zone)]++;
  const view = rows.filter((r) => f === "ALL" || groupOf(r.zone) === f);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? view : view.slice(0, PAGE);
  const pick = (k: typeof f) => { setF(k); setExpanded(false); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc vùng">
        {FILTERS.map((x) => (
          <button key={x.k} onClick={() => pick(x.k)} aria-pressed={f === x.k}
            className={`rounded-lg border px-3 py-1 text-xs ${f === x.k ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>
            {x.label} <span className="opacity-60">{counts[x.k]}</span>
          </button>
        ))}
      </div>
      {view.length === 0 ? (
        <p className="py-2 text-sm text-mute">{scanning ? "Đang quét, chưa có mã đủ điều kiện…" : "Hôm nay chưa có mã nào ở vùng này."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-[11px] text-mute">
              <tr className="border-b border-line">
                <th className="py-1.5 font-normal">Mã</th><th className="font-normal">Công ty</th>
                <th className="text-right font-normal">Giá</th><th className="text-right font-normal">+/−</th>
                <th className="pl-4 font-normal">Vùng</th>
                <th className="text-right font-normal" title="−100: sát đáy … +100: sát đỉnh">Điểm vùng</th>
                <th className="text-right font-normal" title="Điểm cơ bản dài hạn">Dài hạn</th>
                <th className="pl-4 font-normal">Gợi ý</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code} className="group border-b border-line/50 last:border-0">
                  <td className="py-1.5"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="max-w-56 truncate pr-2 text-mute" title={r.company}>
                    <Link href={`/co-phieu/${r.code}`} className="group-hover:text-ink">{r.company}</Link>
                  </td>
                  <td className="num text-right">{nf(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</td>
                  <td className="pl-4"><ZoneBadge zone={r.zone} size="sm" /></td>
                  <td className={`num text-right font-semibold ${TONE[groupOf(r.zone)]}`}>{r.zoneScore}</td>
                  <td className={`num text-right ${tone(r.longScore)}`}>{r.longScore}</td>
                  <td className={`pl-4 text-xs ${groupOf(r.zone) === "WATCH" ? "text-mute" : TONE[groupOf(r.zone)]}`}>{ACTION[r.zone] ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.length > PAGE && (
        <div className="flex justify-center pt-1">
          <button onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}
            className="flex items-center gap-1.5 rounded-lg border border-line px-4 py-1.5 text-xs text-mute hover:border-accent/40 hover:text-accent">
            {expanded ? "Thu gọn" : `Xem thêm ${view.length - PAGE} mã`}
            <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}

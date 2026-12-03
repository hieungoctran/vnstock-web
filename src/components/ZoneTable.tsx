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
  { k: "BOTTOM", label: "Vùng mua" },
  { k: "TOP", label: "Gần đỉnh / vùng bán" },
] as const;

const isBottom = (z: string) => z === "BUY_ZONE";
const ACTION: Record<string, string> = {
  BUY_ZONE: "Cân nhắc mua",
  SELL_ZONE: "Cân nhắc chốt lời",
  NEAR_TOP: "Không mua đuổi",
};

export default function ZoneTable({ rows, scanning }: { rows: ZoneRow[]; scanning: boolean }) {
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("ALL");
  const counts = { ALL: rows.length, BOTTOM: rows.filter((r) => isBottom(r.zone)).length, TOP: rows.filter((r) => !isBottom(r.zone)).length };
  const view = rows.filter((r) => f === "ALL" || (f === "BOTTOM") === isBottom(r.zone));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc vùng">
        {FILTERS.map((x) => (
          <button key={x.k} onClick={() => setF(x.k)} aria-pressed={f === x.k}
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
              {view.map((r) => (
                <tr key={r.code} className="group border-b border-line/50 last:border-0">
                  <td className="py-1.5"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="max-w-56 truncate pr-2 text-mute" title={r.company}>
                    <Link href={`/co-phieu/${r.code}`} className="group-hover:text-ink">{r.company}</Link>
                  </td>
                  <td className="num text-right">{nf(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</td>
                  <td className="pl-4"><ZoneBadge zone={r.zone} size="sm" /></td>
                  <td className={`num text-right font-semibold ${isBottom(r.zone) ? "text-up" : "text-down"}`}>{r.zoneScore}</td>
                  <td className={`num text-right ${tone(r.longScore)}`}>{r.longScore}</td>
                  <td className={`pl-4 text-xs ${isBottom(r.zone) ? "text-up" : "text-down"}`}>{ACTION[r.zone] ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

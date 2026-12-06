"use client";
// "Vùng tiềm năng hằng ngày": buy candidates, stocks in a confirmed bottom (buy zone) or near one. Rows arrive ranked.
import Link from "next/link";
import { useState } from "react";
import { tone, ZoneBadge } from "@/components/ui";
import { nf, pf } from "@/lib/format";
import { FRESH_DAYS, isBuyCandidate } from "@/lib/zoneRank";

export interface ZoneRow {
  code: string; company: string; close: number; changePct: number; zone: string; zoneScore: number;
  shortSignal: string; longScore: number;
  /** sessions in a row in this zone side, 1 = entered today */
  zoneDays?: number | null;
  /** large, steadily profitable company: a deep drop (RISKY_BOTTOM) is shown as worth accumulating */
  reputable?: boolean;
}

const FILTERS = [
  { k: "ALL", label: "Tất cả" },
  { k: "BUY", label: "Cân nhắc mua" },
  { k: "WATCH", label: "Gần đáy · chờ xác nhận" },
  { k: "NEW", label: "Mới vào vùng" },
] as const;
type Group = "BUY" | "WATCH";
const isNew = (r: ZoneRow) => r.zoneDays != null && r.zoneDays >= 1 && r.zoneDays <= FRESH_DAYS;

/** "Mới hôm nay" / "Mới · 2 phiên" / "14 phiên": how long the stock has been in this zone. */
function DaysTag({ d }: { d?: number | null }) {
  if (d == null || d < 1) return null;
  if (d <= FRESH_DAYS) return <span className="whitespace-nowrap rounded border border-accent/40 bg-accent/15 px-1.5 py-px text-[10px] font-semibold text-accent">{d === 1 ? "Mới hôm nay" : `Mới · ${d} phiên`}</span>;
  return <span className="whitespace-nowrap text-[11px] text-mute">{d >= 250 ? "> 1 năm" : `${d} phiên`}</span>;
}

const groupOf = (r: ZoneRow): Group => (isBuyCandidate(r.zone, r.longScore, r.reputable) ? "BUY" : "WATCH");
const TONE: Record<Group, string> = { BUY: "text-up", WATCH: "text-up/60" };
const action = (r: ZoneRow) => (r.zone === "BUY_ZONE" ? "Cân nhắc mua" : r.zone === "RISKY_BOTTOM" ? "Cty lớn giảm sâu · gom dần" : groupOf(r) === "BUY" ? "Cân nhắc mua dần" : "Theo dõi, chờ xác nhận");

/** rows shown per filter: the strongest of each view */
const PAGE = 10;
/** a single filter shows more: every buy candidate fits */
const FILTER_PAGE = 25;
/** "Tất cả": a few of each group (rows arrive grouped and strongest first), spare slots go to the others. */
const QUOTA: Record<Group, number> = { BUY: 8, WATCH: 2 };
function mixTop(rows: ZoneRow[]): ZoneRow[] {
  const take = new Set<ZoneRow>();
  const by = (g: Group) => rows.filter((r) => groupOf(r) === g);
  for (const g of ["BUY", "WATCH"] as Group[]) by(g).slice(0, QUOTA[g]).forEach((r) => take.add(r));
  for (const r of rows) { if (take.size >= PAGE) break; take.add(r); }
  return rows.filter((r) => take.has(r)); // keep the group order
}

/** hrefBase: stock page prefix (US stocks use "/us/"); moreHref: link to the full screener, null to hide it. */
export default function ZoneTable({ rows, scanning, hrefBase = "/co-phieu/", moreHref = "/bo-loc" }: {
  rows: ZoneRow[]; scanning: boolean; hrefBase?: string; moreHref?: string | null;
}) {
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("ALL");
  const counts: Record<string, number> = { ALL: rows.length, NEW: 0, BUY: 0, WATCH: 0 };
  for (const r of rows) { counts[groupOf(r)]++; if (isNew(r)) counts.NEW++; }
  const view = rows.filter((r) => f === "ALL" || (f === "NEW" ? isNew(r) : groupOf(r) === f));
  const shown = f === "ALL" ? mixTop(rows) : view.slice(0, FILTER_PAGE);

  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Lọc vùng">
        {FILTERS.map((x) => (
          <button key={x.k} onClick={() => setF(x.k)} aria-pressed={f === x.k}
            className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1 text-xs ${f === x.k ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>
            {x.label} <span className="opacity-60">{counts[x.k]}</span>
          </button>
        ))}
      </div>
      {view.length === 0 ? (
        <p className="py-2 text-sm text-mute">{scanning ? "Đang quét, chưa có mã đủ điều kiện…" : "Hôm nay chưa có mã nào đủ điều kiện."}</p>
      ) : (
        <>
        {/* phones: one compact card per stock instead of a wide table */}
        <ul className="divide-y divide-line/50 sm:hidden">
          {shown.map((r) => (
            <li key={r.code}>
              <Link href={`${hrefBase}${r.code}`} className="block py-2 active:bg-panel-2">
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold">{r.code}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-mute">{r.company}</span>
                  <span className="num text-sm">{nf(r.close)}</span>
                  <span className={`num w-12 text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <ZoneBadge zone={r.zone} size="sm" />
                  <span className={`num font-semibold ${TONE[groupOf(r)]}`}>{r.zoneScore}</span>
                  <DaysTag d={r.zoneDays} />
                  <span className={`ml-auto ${groupOf(r) === "WATCH" ? "text-mute" : TONE[groupOf(r)]}`}>{action(r)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-[11px] text-mute">
              <tr className="border-b border-line">
                <th className="py-1.5 font-normal">Mã</th><th className="font-normal">Công ty</th>
                <th className="text-right font-normal">Giá</th><th className="text-right font-normal">+/−</th>
                <th className="pl-4 font-normal">Vùng</th>
                <th className="pl-3 font-normal" title="Số phiên liên tiếp mã nằm trong vùng đáy/đỉnh">Trong vùng</th>
                <th className="text-right font-normal" title="−100: sát đáy … +100: sát đỉnh">Điểm vùng</th>
                <th className="text-right font-normal" title="Điểm cơ bản dài hạn">Dài hạn</th>
                <th className="pl-4 font-normal">Gợi ý</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code} className="group border-b border-line/50 last:border-0">
                  <td className="whitespace-nowrap py-1.5"><Link href={`${hrefBase}${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="max-w-56 truncate pr-2 text-mute" title={r.company}>
                    <Link href={`${hrefBase}${r.code}`} className="group-hover:text-ink">{r.company}</Link>
                  </td>
                  <td className="num text-right">{nf(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</td>
                  <td className="pl-4"><ZoneBadge zone={r.zone} size="sm" /></td>
                  <td className="pl-3"><DaysTag d={r.zoneDays} /></td>
                  <td className={`num text-right font-semibold ${TONE[groupOf(r)]}`}>{r.zoneScore}</td>
                  <td className={`num text-right ${tone(r.longScore)}`}>{r.longScore}</td>
                  <td className={`pl-4 text-xs ${groupOf(r) === "WATCH" ? "text-mute" : TONE[groupOf(r)]}`}>{action(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      {view.length > shown.length && (
        <p className="text-right text-[11px] text-mute">
          Top {shown.length} / {view.length} mã{moreHref && <> · <Link href={moreHref} className="text-accent hover:underline">xem đầy đủ trong Bộ lọc →</Link></>}
        </p>
      )}
    </div>
  );
}

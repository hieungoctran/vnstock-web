"use client";
// "Vùng tiềm năng hằng ngày": buy candidates, stocks in a confirmed bottom (buy zone) or near one, VN30 first.
import Link from "next/link";
import { useState } from "react";
import { tone, ZoneBadge } from "@/components/ui";
import { nf, pf } from "@/lib/format";
import { FRESH_DAYS } from "@/lib/zoneRank";

export interface ZoneRow {
  code: string; company: string; close: number; changePct: number; zone: string; zoneScore: number;
  shortSignal: string; longScore: number;
  /** sessions in a row in this zone side, 1 = entered today */
  zoneDays?: number | null;
  /** in the highlighted index (VN30): tagged, ranked first, and has its own filter */
  highlight?: boolean;
}

const FILTERS = [
  { k: "ALL", label: "Tất cả" },
  { k: "HL", label: "" }, // the highlighted index, e.g. "VN30"
  { k: "BUY", label: "Vùng mua" },
  { k: "WATCH", label: "Gần đáy · chờ xác nhận" },
  { k: "NEW", label: "Mới vào vùng" },
] as const;
type Group = "BUY" | "WATCH";
const isNew = (r: ZoneRow) => r.zoneDays != null && r.zoneDays >= 1 && r.zoneDays <= FRESH_DAYS;

const HlTag = ({ label }: { label?: string }) => <span className="ml-1.5 rounded border border-ref/50 px-1 text-[10px] font-semibold text-ref">{label}</span>;

/** "Mới hôm nay" / "Mới · 2 phiên" / "14 phiên": how long the stock has been in this zone. */
function DaysTag({ d }: { d?: number | null }) {
  if (d == null || d < 1) return null;
  if (d <= FRESH_DAYS) return <span className="whitespace-nowrap rounded border border-accent/40 bg-accent/15 px-1.5 py-px text-[10px] font-semibold text-accent">{d === 1 ? "Mới hôm nay" : `Mới · ${d} phiên`}</span>;
  return <span className="whitespace-nowrap text-[11px] text-mute">{d >= 250 ? "> 1 năm" : `${d} phiên`}</span>;
}

const groupOf = (z: string): Group => (z === "BUY_ZONE" ? "BUY" : "WATCH");
const TONE: Record<Group, string> = { BUY: "text-up", WATCH: "text-up/60" };
const ACTION: Record<string, string> = {
  BUY_ZONE: "Cân nhắc mua",
  NEAR_BOTTOM: "Theo dõi, chờ xác nhận",
};

/** rows shown per filter: the strongest of each view */
const PAGE = 10;
/** "Tất cả": a few of each group (rows arrive grouped and strongest first), spare slots go to the others. */
const QUOTA: Record<Group, number> = { BUY: 6, WATCH: 4 };
function mixTop(rows: ZoneRow[]): ZoneRow[] {
  const take = new Set<ZoneRow>();
  const by = (g: Group) => rows.filter((r) => groupOf(r.zone) === g);
  for (const g of ["BUY", "WATCH"] as Group[]) by(g).slice(0, QUOTA[g]).forEach((r) => take.add(r));
  for (const r of rows) { if (take.size >= PAGE) break; take.add(r); }
  return rows.filter((r) => take.has(r)); // keep the group order
}

/** hrefBase: stock page prefix (US stocks use "/us/"); moreHref: link to the full screener, null to hide it. */
/** highlightLabel: name of the index whose stocks are tagged and filterable ("VN30"); omit for none. */
export default function ZoneTable({ rows, scanning, hrefBase = "/co-phieu/", moreHref = "/bo-loc", highlightLabel }: {
  rows: ZoneRow[]; scanning: boolean; hrefBase?: string; moreHref?: string | null; highlightLabel?: string;
}) {
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("ALL");
  const counts: Record<string, number> = { ALL: rows.length, HL: 0, NEW: 0, BUY: 0, WATCH: 0 };
  for (const r of rows) { counts[groupOf(r.zone)]++; if (isNew(r)) counts.NEW++; if (r.highlight) counts.HL++; }
  const filters = FILTERS.filter((x) => x.k !== "HL" || highlightLabel).map((x) => (x.k === "HL" ? { ...x, label: `${highlightLabel} · cân nhắc mua` } : x));
  const view = rows.filter((r) => f === "ALL" || (f === "NEW" ? isNew(r) : f === "HL" ? r.highlight : groupOf(r.zone) === f));
  const shown = f === "ALL" ? mixTop(rows) : view.slice(0, PAGE);

  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Lọc vùng">
        {filters.map((x) => (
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
                  <span className="font-semibold">{r.code}</span>{r.highlight && <HlTag label={highlightLabel} />}
                  <span className="min-w-0 flex-1 truncate text-xs text-mute">{r.company}</span>
                  <span className="num text-sm">{nf(r.close)}</span>
                  <span className={`num w-12 text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <ZoneBadge zone={r.zone} size="sm" />
                  <span className={`num font-semibold ${TONE[groupOf(r.zone)]}`}>{r.zoneScore}</span>
                  <DaysTag d={r.zoneDays} />
                  <span className={`ml-auto ${groupOf(r.zone) === "WATCH" ? "text-mute" : TONE[groupOf(r.zone)]}`}>{ACTION[r.zone] ?? ""}</span>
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
                  <td className="whitespace-nowrap py-1.5"><Link href={`${hrefBase}${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link>{r.highlight && <HlTag label={highlightLabel} />}</td>
                  <td className="max-w-56 truncate pr-2 text-mute" title={r.company}>
                    <Link href={`${hrefBase}${r.code}`} className="group-hover:text-ink">{r.company}</Link>
                  </td>
                  <td className="num text-right">{nf(r.close)}</td>
                  <td className={`num text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</td>
                  <td className="pl-4"><ZoneBadge zone={r.zone} size="sm" /></td>
                  <td className="pl-3"><DaysTag d={r.zoneDays} /></td>
                  <td className={`num text-right font-semibold ${TONE[groupOf(r.zone)]}`}>{r.zoneScore}</td>
                  <td className={`num text-right ${tone(r.longScore)}`}>{r.longScore}</td>
                  <td className={`pl-4 text-xs ${groupOf(r.zone) === "WATCH" ? "text-mute" : TONE[groupOf(r.zone)]}`}>{ACTION[r.zone] ?? ""}</td>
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

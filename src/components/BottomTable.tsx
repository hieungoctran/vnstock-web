"use client";
// "Bắt đáy cổ phiếu uy tín": rows arrive ranked by lib/bottomPick (picks first, nearest the multi-year low first).
import Link from "next/link";
import { useState } from "react";
import { tone } from "@/components/ui";
import { nf, pf } from "@/lib/format";

export interface BottomRow {
  code: string; company: string; close: number; changePct: number;
  group: "PICK" | "LOW_BT";
  /** 0 = at the multi-year low, 1 = at the high */
  rangePos: number;
  aboveLow: number;
  /** BUY win rates over 10 / 20 sessions */
  win10: number | null; win20: number | null;
  charter: number | null;
  bounced: boolean;
  /** sessions in a row in the cheap part of the range */
  days: number | null;
}

/** "Cân nhắc mua": all criteria met (green rank); "Xem xét gom dần": reputable and cheap, backtest below the bar */
const LABEL = { PICK: "Cân nhắc mua", LOW_BT: "Xem xét gom dần" } as const;
function Rank({ n, pick }: { n: number; pick: boolean }) {
  return <span className={`num inline-block w-5 text-right ${pick ? "font-bold text-up" : "text-mute"}`}>{n}</span>;
}
const Advice = ({ pick }: { pick: boolean }) => (
  <span className={`whitespace-nowrap text-[11px] ${pick ? "font-semibold text-up" : "text-mute"}`}>{pick ? LABEL.PICK : LABEL.LOW_BT}</span>
);

/** a small bar: where the price sits between its multi-year low and high */
function RangeBar({ pos }: { pos: number }) {
  const x = Math.max(0, Math.min(1, pos));
  return (
    <span className="inline-flex items-center gap-1.5" title={`${pf(x, 0)} biên 3 năm (0% = thấp nhất, 100% = cao nhất)`}>
      <span className="relative h-1.5 w-14 rounded-full bg-gradient-to-r from-up/60 via-line to-down/50">
        <span className="absolute top-1/2 h-2.5 w-1 -translate-y-1/2 rounded-sm bg-ink" style={{ left: `calc(${x * 100}% - 2px)` }} />
      </span>
      <span className="num text-xs">{pf(x, 0)}</span>
    </span>
  );
}

const win = (x: number | null) => <span className={x == null ? "text-mute" : x >= 0.55 ? "text-up" : x < 0.5 ? "text-down" : ""}>{x == null ? "—" : pf(x, 0)}</span>;
const Bounce = ({ on }: { on: boolean }) => on
  ? <span className="whitespace-nowrap rounded border border-up/40 bg-up/15 px-1.5 py-px text-[10px] font-semibold text-up">Đã bật lên</span>
  : <span className="whitespace-nowrap text-[11px] text-mute">Chưa bật lên</span>;
const days = (d: number | null) => (d == null || d < 1 ? "" : d <= 3 ? (d === 1 ? "Mới hôm nay" : `Mới · ${d} phiên`) : d >= 250 ? "> 1 năm" : `${d} phiên`);

const PAGE = 15;

export default function BottomTable({ rows, scanning }: { rows: BottomRow[]; scanning: boolean }) {
  const [all, setAll] = useState(false);
  // rows arrive ranked: "Cân nhắc mua" first, then "Xem xét gom dần", nearest the 3-year low first within each
  const view = rows;
  const shown = all ? view : view.slice(0, PAGE);
  return (
    <div className="space-y-3">
      {view.length === 0 ? (
        <p className="py-2 text-sm text-mute">{scanning ? "Đang quét, chưa có mã đủ điều kiện…" : "Hôm nay chưa có công ty lớn, uy tín nào ở vùng giá thấp nhất 3 năm."}</p>
      ) : (
        <>
          <ul className="divide-y divide-line/50 sm:hidden">
            {shown.map((r, k) => (
              <li key={r.code}>
                <Link href={`/co-phieu/${r.code}`} className="block py-2 active:bg-panel-2">
                  <div className="flex items-baseline gap-2">
                    <Rank n={k + 1} pick={r.group === "PICK"} />
                    <span className="font-semibold">{r.code}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-mute">{r.company}</span>
                    <span className="num text-sm">{nf(r.close)}</span>
                    <span className={`num w-12 text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-xs">
                    <Advice pick={r.group === "PICK"} />
                    <RangeBar pos={r.rangePos} />
                    <span className="text-mute">cách đáy <span className="num text-ink">{pf(r.aboveLow, 0, true)}</span></span>
                    <span className="text-mute">backtest {win(r.win10)}/{win(r.win20)}</span>
                    <Bounce on={r.bounced} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-[11px] text-mute">
                <tr className="border-b border-line">
                  <th className="w-7 py-1.5 text-right font-normal">#</th><th className="pl-3 font-normal">Mã</th><th className="font-normal">Công ty</th>
                  <th className="text-right font-normal">Giá</th><th className="text-right font-normal">+/−</th>
                  <th className="pl-4 font-normal" title="Vị trí giá giữa mức thấp nhất (0%) và cao nhất (100%) của 3 năm">Biên giá 3 năm</th>
                  <th className="text-right font-normal" title="Giá hiện tại so với giá đóng cửa thấp nhất 3 năm">Cách đáy 3 năm</th>
                  <th className="pl-4 text-right font-normal" title="Tỷ lệ tín hiệu BUY của mã này tăng giá sau 10 / 20 phiên, chạy lại ~5 năm">Backtest BUY 10p / 20p</th>
                  <th className="text-right font-normal">Vốn điều lệ</th>
                  <th className="pl-4 font-normal">Gợi ý</th>
                  <th className="pl-3 font-normal">Tín hiệu</th>
                  <th className="pl-3 font-normal" title="Số phiên liên tiếp giá ở vùng thấp nhất 3 năm">Trong vùng</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, k) => (
                  <tr key={r.code} className="group border-b border-line/50 last:border-0">
                    <td className="py-1.5 text-right"><Rank n={k + 1} pick={r.group === "PICK"} /></td>
                    <td className="whitespace-nowrap pl-3"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                    <td className="max-w-52 truncate pr-2 text-mute" title={r.company}><Link href={`/co-phieu/${r.code}`} className="group-hover:text-ink">{r.company}</Link></td>
                    <td className="num text-right">{nf(r.close)}</td>
                    <td className={`num text-right text-xs ${tone(r.changePct)}`}>{pf(r.changePct, 1, true)}</td>
                    <td className="pl-4"><RangeBar pos={r.rangePos} /></td>
                    <td className="num text-right">{pf(r.aboveLow, 0, true)}</td>
                    <td className="num pl-4 text-right">{win(r.win10)} <span className="text-mute">/</span> {win(r.win20)}</td>
                    <td className="num text-right text-mute">{r.charter ? `${nf(r.charter / 1e9, 0)} tỷ` : "—"}</td>
                    <td className="pl-4"><Advice pick={r.group === "PICK"} /></td>
                    <td className="pl-3"><Bounce on={r.bounced} /></td>
                    <td className="whitespace-nowrap pl-3 text-[11px] text-mute">{days(r.days)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.length > PAGE && (
            <button onClick={() => setAll(!all)} className="text-[11px] text-accent hover:underline">
              {all ? "Thu gọn" : `Xem tất cả ${view.length} mã`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

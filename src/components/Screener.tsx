"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SignalBadge, tone, ZoneBadge } from "@/components/ui";
import type { ScoreRow } from "@/lib/cache";
import { nf, pf, ty, usd } from "@/lib/format";

type Key = keyof ScoreRow;
const COLS: { k: Key; l: string; num?: boolean }[] = [
  { k: "code", l: "Mã" }, { k: "floor", l: "Sàn" }, { k: "industry", l: "Ngành" },
  { k: "close", l: "Giá", num: true }, { k: "change_pct", l: "+/−", num: true }, { k: "avg_value", l: "GTGD TB20", num: true },
  { k: "short_score", l: "Ngắn hạn", num: true }, { k: "long_score", l: "Dài hạn", num: true }, { k: "zone_score", l: "Vùng giá", num: true },
  { k: "pe", l: "P/E", num: true }, { k: "pb", l: "P/B", num: true }, { k: "roe", l: "ROE", num: true },
];

const sel = "min-w-0 rounded-md border border-line bg-panel px-2 py-1.5 text-sm outline-none focus:border-accent";
// columns left out on phones, where the table scrolls sideways
const DESKTOP_ONLY = new Set<Key>(["floor", "industry"]);

/** Market-wide screener over the latest scan: Vietnam (/bo-loc) or the S&P 500 (/us/bo-loc). */
export default function Screener({ market = "vn" }: { market?: "vn" | "us" }) {
  const us = market === "us";
  const href = (code: string) => (us ? `/us/${code}` : `/co-phieu/${code}`);
  // liquidity floor: billions of VND, or millions of USD
  const LIQ = us ? [0, 20, 50, 200, 1000] : [0, 1, 5, 20, 100];
  const liqUnit = us ? 1e6 : 1e9;
  const [rows, setRows] = useState<ScoreRow[] | null>(null);
  const [q, setQ] = useState("");
  const [floor, setFloor] = useState("");
  const [industry, setIndustry] = useState("");
  const [shortSig, setShortSig] = useState("");
  const [longSig, setLongSig] = useState("");
  const [zone, setZone] = useState("");
  const [minLiq, setMinLiq] = useState(us ? 20 : 1);
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>({ k: "short_score", dir: -1 });

  useEffect(() => { fetch(us ? "/api/us/scores" : "/api/scores").then((r) => r.json()).then(setRows); }, [us]);

  const industries = useMemo(() => [...new Set((rows ?? []).map((r) => r.industry).filter(Boolean))].sort() as string[], [rows]);

  const view = useMemo(() => {
    const s = q.trim().toUpperCase();
    return (rows ?? [])
      .filter((r) => (!s || r.code.includes(s) || r.name.toUpperCase().includes(s))
        && (!floor || r.floor === floor) && (!industry || r.industry === industry)
        && (!shortSig || r.short_signal === shortSig) && (!longSig || r.long_signal === longSig)
        && (!zone || (zone === "BOTTOM" ? r.zone === "BUY_ZONE" || r.zone === "NEAR_BOTTOM" : zone === "TOP" ? r.zone === "SELL_ZONE" || r.zone === "NEAR_TOP" : r.zone === zone))
        && r.avg_value >= minLiq * liqUnit)
      .sort((a, b) => {
        const x = a[sort.k], y = b[sort.k];
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
      });
  }, [rows, q, floor, industry, shortSig, longSig, zone, minLiq, sort, liqUnit]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{us ? "Bộ lọc cổ phiếu Mỹ · S&P 500" : "Bộ lọc cổ phiếu"}</h1>
          <p className="text-sm text-mute">Kết quả từ lần quét gần nhất. Bấm vào tiêu đề cột để sắp xếp.</p>
        </div>
        <span className="text-sm text-mute">{rows ? `${view.length} / ${rows.length} mã` : "Đang tải…"}</span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mã / tên" className={`${sel} col-span-2 sm:w-36`} />
        <select value={floor} onChange={(e) => setFloor(e.target.value)} className={sel}>
          <option value="">Mọi sàn</option>{(us ? ["NYSE", "NASDAQ"] : ["HOSE", "HNX", "UPCOM"]).map((f) => <option key={f}>{f}</option>)}
        </select>
        <select value={industry} onChange={(e) => setIndustry(e.target.value)} className={sel}>
          <option value="">Mọi ngành</option>{industries.map((i) => <option key={i}>{i}</option>)}
        </select>
        <select value={shortSig} onChange={(e) => setShortSig(e.target.value)} className={sel}>
          <option value="">Ngắn hạn: tất cả</option><option value="BUY">Ngắn hạn: BUY</option><option value="HOLD">Ngắn hạn: THEO DÕI</option><option value="SELL">Ngắn hạn: SELL</option>
        </select>
        <select value={longSig} onChange={(e) => setLongSig(e.target.value)} className={sel}>
          <option value="">Dài hạn: tất cả</option><option value="BUY">Dài hạn: BUY</option><option value="HOLD">Dài hạn: THEO DÕI</option><option value="SELL">Dài hạn: SELL</option>
        </select>
        <select value={zone} onChange={(e) => setZone(e.target.value)} className={sel}>
          <option value="">Vùng giá: tất cả</option>
          <option value="BUY_ZONE">Vùng mua (đáy đã xác nhận)</option>
          <option value="BOTTOM">Gần đáy (mọi mức)</option>
          <option value="RISKY_BOTTOM">Giảm sâu, cơ bản yếu</option>
          <option value="NEUTRAL">Trung tính</option>
          <option value="TOP">Gần đỉnh / vùng bán</option>
        </select>
        <select value={minLiq} onChange={(e) => setMinLiq(+e.target.value)} className={sel}>
          {LIQ.map((v) => <option key={v} value={v}>GTGD ≥ {us ? usd(v * 1e6, 0) : `${v} tỷ`}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="sticky-col w-full text-sm [--sticky-head:var(--color-panel-2)]">
          <thead className="sticky top-0 bg-panel-2 text-xs text-mute">
            <tr>
              {COLS.map((c) => (
                <th key={c.k} onClick={() => setSort((s) => ({ k: c.k, dir: s.k === c.k ? (-s.dir as 1 | -1) : c.num ? -1 : 1 }))}
                  className={`cursor-pointer select-none px-3 py-2 whitespace-nowrap hover:text-ink ${c.num ? "text-right" : "text-left"} ${DESKTOP_ONLY.has(c.k) ? "hidden sm:table-cell" : ""}`}>
                  {c.l}{sort.k === c.k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.slice(0, 500).map((r) => (
              <tr key={r.code} className="border-t border-line/60 hover:bg-panel-2">
                <td className="px-3 py-1.5"><Link href={href(r.code)} className="font-semibold hover:text-accent">{r.code}</Link>
                  <div className="max-w-28 truncate text-[11px] text-mute sm:max-w-48">{r.name}</div></td>
                <td className="hidden px-3 text-mute sm:table-cell">{r.floor}</td>
                <td className="hidden max-w-40 truncate px-3 text-mute sm:table-cell">{r.industry ?? "—"}</td>
                <td className="num px-3 text-right">{nf(r.close)}</td>
                <td className={`num px-3 text-right ${tone(r.change_pct)}`}>{pf(r.change_pct, 1, true)}</td>
                <td className="num px-3 text-right">{us ? usd(r.avg_value) : ty(r.avg_value)}</td>
                <td className="px-3 text-right whitespace-nowrap"><span className={`num mr-2 ${tone(r.short_score)}`}>{r.short_score}</span><SignalBadge signal={r.short_signal} size="sm" /></td>
                <td className="px-3 text-right whitespace-nowrap"><span className={`num mr-2 ${tone(r.long_score)}`}>{r.long_score}</span><SignalBadge signal={r.long_signal} size="sm" /></td>
                <td className="px-3 text-right whitespace-nowrap">{r.zone ? <><span className="num mr-2 text-mute">{r.zone_score}</span><ZoneBadge zone={r.zone} size="sm" /></> : <span className="text-mute">—</span>}</td>
                <td className="num px-3 text-right">{nf(r.pe, 1)}</td>
                <td className="num px-3 text-right">{nf(r.pb, 2)}</td>
                <td className="num px-3 text-right">{pf(r.roe)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 && <p className="p-6 text-center text-sm text-mute">{us ? "Chưa có dữ liệu: máy chủ tự quét S&P 500 sau mỗi phiên Mỹ." : <>Chưa có dữ liệu. Về trang chủ và bấm &quot;Quét VN30&quot; hoặc quét toàn thị trường.</>}</p>}
        {view.length > 500 && <p className="p-3 text-center text-xs text-mute">Hiển thị 500 mã đầu. Thu hẹp bộ lọc để xem thêm.</p>}
      </div>
    </div>
  );
}

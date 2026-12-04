"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { WarrantQuote } from "@/lib/derivatives";
import { dmy, nf, pf } from "@/lib/format";
import { marketOpenNow } from "@/lib/market";

type Sort = "lastTrading" | "toBreakEven" | "volume";

export default function WarrantTable({ underlyings, initial }: { underlyings: { code: string; count: number }[]; initial: string }) {
  const [u, setU] = useState(initial);
  const [rows, setRows] = useState<WarrantQuote[] | null>(null);
  const [error, setError] = useState(false);
  const [sort, setSort] = useState<Sort>("toBreakEven");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (first: boolean) => {
      if (first) { setRows(null); setError(false); }
      try {
        const r = await fetch(`/api/derivatives/cw?u=${u}`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = (await r.json()) as { rows: WarrantQuote[] };
        if (!stop) setRows(j.rows);
      } catch { if (!stop && first) setError(true); }
      if (!stop && marketOpenNow()) timer = setTimeout(() => load(false), 60_000);
    };
    load(true);
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, [u]);

  const sorted = useMemo(() => {
    if (!rows) return null;
    const key = (r: WarrantQuote) =>
      sort === "lastTrading" ? Date.parse(r.lastTrading) : sort === "volume" ? -(r.volume ?? 0) : r.toBreakEven ?? Infinity;
    return [...rows].sort((a, b) => key(a) - key(b));
  }, [rows, sort]);

  const shown = underlyings.filter((x) => !filter || x.code.includes(filter.toUpperCase()));
  const top = shown.slice(0, filter ? 40 : 16);
  const spot = rows?.[0]?.underlyingPrice;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Lọc mã cơ sở…" aria-label="Lọc mã cơ sở"
          className="w-32 rounded-md border border-line bg-bg px-2 py-1 text-xs outline-none focus:border-accent" />
        {top.map((x) => (
          <button key={x.code} onClick={() => setU(x.code)} aria-pressed={u === x.code}
            className={`rounded-md border px-2 py-1 text-xs ${u === x.code ? "border-accent bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>
            {x.code} <span className="opacity-60">{x.count}</span>
          </button>
        ))}
        {!filter && underlyings.length > top.length && <span className="text-xs text-mute">+{underlyings.length - top.length} mã khác (gõ để lọc)</span>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
        <span>
          Chứng quyền mua trên <Link href={`/co-phieu/${u}`} className="font-semibold text-ink hover:text-accent">{u}</Link>
          {spot ? <> · giá cơ sở <b className="num text-ink">{nf(spot, 0)}</b> đ</> : null}
          {sorted ? <> · {sorted.length} mã</> : null}
        </span>
        <label className="flex items-center gap-1.5">Sắp xếp
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded border border-line bg-bg px-1.5 py-0.5 text-ink">
            <option value="toBreakEven">Gần hòa vốn nhất</option>
            <option value="volume">Khối lượng lớn nhất</option>
            <option value="lastTrading">Sắp đáo hạn</option>
          </select>
        </label>
      </div>

      {error ? <p className="text-sm text-down">Không tải được dữ liệu chứng quyền. Thử lại sau.</p>
        : !sorted ? (
          <div className="flex items-center gap-2 py-6 text-sm text-mute" role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" /> Đang tải giá chứng quyền… (lần đầu có thể mất khoảng 10 giây)
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="sticky-col w-full min-w-[820px] text-sm">
              <thead className="text-left text-[11px] text-mute">
                <tr className="border-b border-line">
                  <th className="py-1.5 pr-3 font-normal">Mã CW</th><th className="font-normal">TCPH</th>
                  <th className="text-right font-normal">Giá CW</th><th className="text-right font-normal">+/−</th>
                  <th className="text-right font-normal">KL</th><th className="text-right font-normal">Giá thực hiện</th>
                  <th className="text-right font-normal">Tỷ lệ</th><th className="text-right font-normal" title="Giá cơ sở cần đạt khi đáo hạn để người mua CW hòa vốn">Giá hòa vốn</th>
                  <th className="text-right font-normal" title="Cơ sở cần tăng thêm bao nhiêu để đạt giá hòa vốn">Cách hòa vốn</th>
                  <th className="text-center font-normal">Trạng thái</th><th className="text-right font-normal">GDCC</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.code} className="border-b border-line/50">
                    <td className="py-1.5 pr-3 font-semibold" title={r.name}>{r.code}</td>
                    <td className="text-mute">{r.issuer}</td>
                    <td className="num text-right">{nf(r.price, 0)}</td>
                    <td className={`num text-right text-xs ${(r.changePct ?? 0) > 0 ? "text-up" : (r.changePct ?? 0) < 0 ? "text-down" : "text-ref"}`}>{pf(r.changePct, 1, true)}</td>
                    <td className="num text-right text-mute">{nf(r.volume, 0)}</td>
                    <td className="num text-right">{nf(r.exercisePrice, 0)}</td>
                    <td className="num text-right text-mute">{nf(r.ratio, 2)}:1</td>
                    <td className="num text-right">{nf(r.breakEven, 0)}</td>
                    <td className={`num text-right ${(r.toBreakEven ?? 0) <= 0 ? "text-up" : (r.toBreakEven ?? 0) > 0.2 ? "text-down" : "text-ink"}`}>{pf(r.toBreakEven, 1, true)}</td>
                    <td className="text-center">
                      {r.moneyness && <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.moneyness === "ITM" ? "bg-up/15 text-up" : r.moneyness === "ATM" ? "bg-ref/15 text-ref" : "bg-down/15 text-down"}`}>{r.moneyness}</span>}
                    </td>
                    <td className={`num text-right text-xs ${r.daysLeft <= 14 ? "text-down" : "text-mute"}`} title={`Đáo hạn ${dmy(r.expiry)}`}>{dmy(r.lastTrading)} · {r.daysLeft}n</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <p className="text-[11px] leading-relaxed text-mute">
        Giá hòa vốn = giá thực hiện + giá CW × tỷ lệ chuyển đổi. ITM: giá cơ sở đã cao hơn giá thực hiện; OTM: còn thấp hơn. GDCC: ngày giao dịch cuối cùng, số ngày còn lại.
        CW mất toàn bộ giá trị nếu đáo hạn mà giá cơ sở không vượt giá thực hiện.
      </p>
    </div>
  );
}

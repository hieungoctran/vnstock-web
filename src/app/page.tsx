import { headers } from "next/headers";
import Link from "next/link";
import NewsFeed from "@/components/NewsFeed";
import ScanPanel from "@/components/ScanPanel";
import SeriesChart from "@/components/SeriesChart";
import ZoneTable, { type ZoneRow } from "@/components/ZoneTable";
import zoneStats from "@/data/zone-backtest.json";
import { Panel, tone } from "@/components/ui";
import { listScores, type ScoreRow } from "@/lib/cache";
import { nf, pf, ty } from "@/lib/format";
import { canScan } from "@/lib/access";
import { getMarketNews } from "@/lib/news";
import { scanStatus } from "@/lib/scan";
import { shortCompany } from "@/lib/search";
import { getBars, getStockList } from "@/lib/providers";

export const dynamic = "force-dynamic";

const INDICES = [["VNINDEX", "VN-Index"], ["VN30", "VN30"], ["HNX", "HNX-Index"], ["UPCOM", "UPCoM-Index"]];
const MIN_LIQ = 5e9; // 5 tỷ/phiên

export default async function Home() {
  const newsP = getMarketNews().catch(() => ({ items: [], fetchedAt: Date.now(), failed: [] }));
  const idx = await Promise.all(INDICES.map(async ([s, n]) => ({ s, n, bars: (await getBars(s, 1).catch(() => [])).slice(-120) })));
  const news = await newsP;
  const companies = new Map((await getStockList().catch(() => [])).map((x) => [x.code, x.companyName]));
  const scores = listScores();
  const liquid = scores.filter((s) => s.avg_value >= MIN_LIQ);
  const top = (arr: ScoreRow[], key: "short_score" | "long_score", dir: 1 | -1, signal: string) =>
    arr.filter((s) => (key === "short_score" ? s.short_signal : s.long_signal) === signal)
      .sort((a, b) => dir * (b[key] - a[key])).slice(0, 10);
  const scanning = scanStatus().running;
  const updatedAt = scores.length ? Math.max(...scores.map((s) => s.updated_at)) : null;
  // confirmed bottoms, then unconfirmed bottoms (deepest first), then tops (confirmed first, highest first)
  const zoneRank = (r: ScoreRow) => (r.zone === "BUY_ZONE" ? 0 : r.zone === "SELL_ZONE" ? 1 : 2);
  // every liquid stock in a zone, strongest first per group; the table shows the top 10 of each filter
  const bottoms = liquid.filter((s) => s.zone === "BUY_ZONE").sort((a, b) => (a.zone_score ?? 0) - (b.zone_score ?? 0));
  const watch = liquid.filter((s) => s.zone === "NEAR_BOTTOM").sort((a, b) => (a.zone_score ?? 0) - (b.zone_score ?? 0));
  const tops = liquid.filter((s) => s.zone === "SELL_ZONE" || s.zone === "NEAR_TOP")
    .sort((a, b) => zoneRank(a) - zoneRank(b) || (b.zone_score ?? 0) - (a.zone_score ?? 0));
  const zoneRows: ZoneRow[] = [...bottoms, ...watch, ...tops]
    .map((s) => ({
      code: s.code, company: shortCompany(companies.get(s.code) || s.name), close: s.close, changePct: s.change_pct,
      zone: s.zone!, zoneScore: s.zone_score ?? 0, shortSignal: s.short_signal, longScore: s.long_score,
    }));
  const zs = zoneStats.zones.BUY_ZONE, zb = zoneStats.baseline;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {idx.map(({ s, n, bars }) => {
          const l = bars.at(-1), p = bars.at(-2);
          const chg = l && p ? l.close / p.close - 1 : 0;
          return (
            <div key={s} className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-xs text-mute sm:text-sm">{n}</span>
                <span className={`num text-xs sm:text-sm ${tone(chg)}`}>{pf(chg, 2, true)}</span>
              </div>
              <div className="num mt-1 text-xl font-semibold sm:text-2xl">{nf(l?.close)}</div>
              <div className="mt-2"><SeriesChart data={bars.map((b) => ({ time: b.time, value: b.close }))} kind="area" color={chg >= 0 ? "#22c55e" : "#ef4444"} height={70} /></div>
            </div>
          );
        })}
      </div>

      <Panel title="Vùng tiềm năng hằng ngày" right={<Link href="/bo-loc" className="text-xs text-accent hover:underline">Lọc theo vùng giá →</Link>}>
        <p className="mb-3 text-xs leading-relaxed text-mute">
          Mã thanh khoản tốt đang ở <b className="text-up">vùng đáy đã có tín hiệu bật lên</b>, <b className="text-up/70">gần đáy nhưng chưa xác nhận</b> (chỉ nên theo dõi) hoặc <b className="text-down">gần vùng đỉnh</b>, cập nhật mỗi ngày sau phiên.
          Kiểm chứng 2022–2026: sau khi vào vùng mua, giá tăng sau 20 phiên {pf(zs.up20, 0)} số lần (LN TB {pf(zs.avg20, 1, true)}), so với {pf(zb.up20, 0)} ({pf(zb.avg20, 1, true)}) nếu mua ngày bất kỳ.
          Vùng đỉnh nên hiểu là &quot;không mua đuổi&quot;, không phải chắc chắn sẽ giảm.
        </p>
        <ZoneTable rows={zoneRows} scanning={scanning} />
      </Panel>

      <Panel title="Bảng xếp hạng tín hiệu" right={<Link href="/bo-loc" className="text-xs text-accent hover:underline">Mở bộ lọc đầy đủ →</Link>}>
        <ScanPanel count={scores.length} updatedAt={updatedAt} allowScan={canScan(await headers())} />
        {scores.length === 0 ? (
          <p className="mt-4 text-sm text-mute">Chưa có dữ liệu xếp hạng. Chạy quét trên máy chủ để bắt đầu, hoặc tìm một mã ở ô tìm kiếm phía trên.</p>
        ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <TopList horizon="Ngắn hạn" note="1–4 tuần" signal="BUY" rows={top(liquid, "short_score", 1, "BUY")} k="short_score" names={companies} scanning={scanning} />
            <TopList horizon="Ngắn hạn" note="1–4 tuần" signal="SELL" rows={top(liquid, "short_score", -1, "SELL")} k="short_score" names={companies} scanning={scanning} />
            <TopList horizon="Dài hạn" note="6–12 tháng" signal="BUY" rows={top(liquid, "long_score", 1, "BUY")} k="long_score" names={companies} scanning={scanning} />
            <TopList horizon="Dài hạn" note="6–12 tháng" signal="SELL" rows={top(liquid, "long_score", -1, "SELL")} k="long_score" names={companies} scanning={scanning} />
          </div>
        )}
        {scores.length > 0 && <p className="mt-4 text-xs text-mute">Chỉ tính mã có giá trị giao dịch TB 20 phiên ≥ {ty(MIN_LIQ, 0)}.</p>}
      </Panel>

      <Panel title="Tin chứng khoán trong ngày" right={<Link href="/tin-tuc" className="text-xs text-accent hover:underline">Xem tất cả tin →</Link>}>
        <NewsFeed initial={news.items} initialFetchedAt={news.fetchedAt} mode="compact" limit={10} />
      </Panel>
    </div>
  );
}

function TrendIcon({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {up ? <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></> : <><path d="M3 7l6 6 4-4 8 8" /><path d="M15 17h6v-6" /></>}
    </svg>
  );
}

function TopList({ horizon, note, signal, rows, k, names, scanning }: {
  horizon: string; note: string; signal: "BUY" | "SELL"; rows: ScoreRow[]; k: "short_score" | "long_score"; names: Map<string, string>; scanning: boolean;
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
                  <td className="py-1.5"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="hidden truncate pr-2 text-mute sm:table-cell" title={full}>
                    <Link href={`/co-phieu/${r.code}`} className="group-hover:text-ink">{shortCompany(full)}</Link>
                  </td>
                  <td className="num text-right">{nf(r.close)}</td>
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

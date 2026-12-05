// Thị trường US: same layout as the Vietnamese home page, for the S&P 500.
import Link from "next/link";
import MarketTabs from "@/components/MarketTabs";
import SeriesChart from "@/components/SeriesChart";
import TopList from "@/components/TopList";
import UsSearch from "@/components/UsSearch";
import ZoneTable, { type ZoneRow } from "@/components/ZoneTable";
import { Panel, tone } from "@/components/ui";
import type { ScoreRow } from "@/lib/cache";
import { nf, pf, usd } from "@/lib/format";
import { getIndexBars, listUsScores, US_INDICES, US_STOCKS, usScanStatus } from "@/lib/us";
import { getUsMarketNews } from "@/lib/us/news";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thị trường US (S&P 500) — VN Stock Lens" };

const MIN_LIQ = 20e6; // $20M/phiên
const vnTime = (t: number) => new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export default async function UsHome() {
  const newsP = getUsMarketNews().catch(() => []);
  const idx = await Promise.all(US_INDICES.map(async ([s, n]) => ({ s, n, bars: (await getIndexBars(s).catch(() => [])).slice(-120) })));
  const news = await newsP;
  const names = new Map(US_STOCKS.map((x) => [x.code, x.name]));
  const scores = listUsScores();
  const liquid = scores.filter((s) => s.avg_value >= MIN_LIQ);
  const top = (arr: ScoreRow[], key: "short_score" | "long_score", dir: 1 | -1, signal: string) =>
    arr.filter((s) => (key === "short_score" ? s.short_signal : s.long_signal) === signal)
      .sort((a, b) => dir * (b[key] - a[key])).slice(0, 10);
  const st = usScanStatus();
  const updatedAt = scores.length ? Math.max(...scores.map((s) => s.updated_at)) : null;
  const zoneRank = (r: ScoreRow) => (r.zone === "BUY_ZONE" ? 0 : r.zone === "SELL_ZONE" ? 1 : 2);
  const bottoms = liquid.filter((s) => s.zone === "BUY_ZONE").sort((a, b) => (a.zone_score ?? 0) - (b.zone_score ?? 0));
  const watch = liquid.filter((s) => s.zone === "NEAR_BOTTOM").sort((a, b) => (a.zone_score ?? 0) - (b.zone_score ?? 0));
  const tops = liquid.filter((s) => s.zone === "SELL_ZONE" || s.zone === "NEAR_TOP")
    .sort((a, b) => zoneRank(a) - zoneRank(b) || (b.zone_score ?? 0) - (a.zone_score ?? 0));
  const zoneRows: ZoneRow[] = [...bottoms, ...watch, ...tops].map((s) => ({
    code: s.code, company: names.get(s.code) || s.name, close: s.close, changePct: s.change_pct,
    zone: s.zone!, zoneScore: s.zone_score ?? 0, shortSignal: s.short_signal, longScore: s.long_score,
  }));

  return (
    <div className="space-y-6">
      <MarketTabs />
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

      <UsSearch stocks={US_STOCKS.map((x) => ({ code: x.code, name: x.name }))} />

      <Panel title="Vùng tiềm năng hằng ngày · S&P 500">
        <p className="mb-3 text-xs leading-relaxed text-mute">
          Cổ phiếu S&amp;P 500 thanh khoản ≥ {usd(MIN_LIQ, 0)}/phiên đang ở <b className="text-up">vùng đáy đã có tín hiệu bật lên</b>, <b className="text-up/70">gần đáy nhưng chưa xác nhận</b> hoặc <b className="text-down">gần vùng đỉnh</b>,
          cập nhật mỗi ngày sau khi phiên Mỹ đóng cửa (khoảng 4–5 giờ sáng giờ Việt Nam). Cùng bộ luật với thị trường VN, giá tính bằng USD.
          Vùng đỉnh nên hiểu là &quot;không mua đuổi&quot;, không phải chắc chắn sẽ giảm.
        </p>
        <ZoneTable rows={zoneRows} scanning={st.running} hrefBase="/us/" moreHref={null} />
      </Panel>

      <Panel title="Bảng xếp hạng tín hiệu · S&P 500" right={
        <span className="text-xs text-mute">{st.running ? `Đang quét ${st.done}/${st.total}…` : updatedAt ? `${scores.length} mã · cập nhật ${vnTime(updatedAt)}` : ""}</span>
      }>
        {scores.length === 0 ? (
          <p className="text-sm text-mute">{st.running ? `Đang quét lần đầu (${st.done}/${st.total} mã), tải lại trang sau vài phút.` : "Chưa có dữ liệu xếp hạng: máy chủ sẽ tự quét sau phiên Mỹ. Bạn vẫn có thể xem từng mã qua ô tìm kiếm phía trên."}</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <TopList horizon="Ngắn hạn" note="1–4 tuần" signal="BUY" rows={top(liquid, "short_score", 1, "BUY")} k="short_score" names={names} scanning={st.running} hrefBase="/us/" />
            <TopList horizon="Ngắn hạn" note="1–4 tuần" signal="SELL" rows={top(liquid, "short_score", -1, "SELL")} k="short_score" names={names} scanning={st.running} hrefBase="/us/" />
            <TopList horizon="Dài hạn" note="6–12 tháng" signal="BUY" rows={top(liquid, "long_score", 1, "BUY")} k="long_score" names={names} scanning={st.running} hrefBase="/us/" />
            <TopList horizon="Dài hạn" note="6–12 tháng" signal="SELL" rows={top(liquid, "long_score", -1, "SELL")} k="long_score" names={names} scanning={st.running} hrefBase="/us/" />
          </div>
        )}
        {scores.length > 0 && <p className="mt-4 text-xs text-mute">Chỉ tính mã có giá trị giao dịch TB 20 phiên ≥ {usd(MIN_LIQ, 0)}.</p>}
      </Panel>

      <Panel title="Tin thị trường Mỹ" right={<span className="text-xs text-mute">CNBC · MarketWatch · Investing.com (tiếng Anh)</span>}>
        {news.length === 0 ? <p className="text-sm text-mute">Chưa tải được tin.</p> : (
          <ul className="divide-y divide-line/60">
            {news.slice(0, 12).map((n) => (
              <li key={n.link} className="py-2">
                <a href={n.link} target="_blank" rel="noopener noreferrer" className="text-sm hover:text-accent">{n.title}</a>
                <div className="mt-0.5 text-[11px] text-mute">{n.source} · {vnTime(n.ts)}</div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <p className="text-xs text-mute">Giá và báo cáo tài chính: Yahoo Finance (giá ngày, có thể trễ). <Link href="/" className="text-accent hover:underline">← Về thị trường VN</Link></p>
    </div>
  );
}

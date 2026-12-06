import type { Metadata } from "next";
// Thị trường US: same layout as the Vietnamese home page, for the S&P 500.
import Link from "next/link";
import SeriesChart from "@/components/SeriesChart";
import TopList from "@/components/TopList";
import UsSearch from "@/components/UsSearch";
import ZoneTable, { type ZoneRow } from "@/components/ZoneTable";
import { Panel, tone } from "@/components/ui";
import { rankZoneRows } from "@/lib/zoneRank";
import type { ScoreRow } from "@/lib/cache";
import { nf, pf, usd } from "@/lib/format";
import { getIndexBars, listUsScores, US_INDICES, US_STOCKS, usScanStatus } from "@/lib/us";
import { getUsMarketNews } from "@/lib/us/news";
import { listEarnings, nyDate, reportTime } from "@/lib/us/earnings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Thị trường US (S&P 500)", alternates: { canonical: "/us" }, description: "Thị trường chứng khoán Mỹ (S&P 500): chỉ số, cổ phiếu ở vùng mua, tín hiệu ngắn hạn và dài hạn cho nhà đầu tư Việt Nam." };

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
  const now = Date.now();
  const earnings = listEarnings(nyDate(now), nyDate(now, 14)).filter((e) => now < reportTime(e.date, e.timing)).slice(0, 8);
  const updatedAt = scores.length ? Math.max(...scores.map((s) => s.updated_at)) : null;
  // newest entries first in each group, so the table changes as stocks enter and leave their zones
  const zoneRows: ZoneRow[] = rankZoneRows(liquid).map((s) => ({
    code: s.code, company: names.get(s.code) || s.name, close: s.close, changePct: s.change_pct,
    zone: s.zone!, zoneScore: s.zone_score ?? 0, shortSignal: s.short_signal, longScore: s.long_score, zoneDays: s.zone_days, reputable: !!s.reputable,
  }));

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

      <UsSearch stocks={US_STOCKS.map((x) => ({ code: x.code, name: x.name }))} />

      <Panel title="Vùng tiềm năng hằng ngày · S&P 500" right={<Link href="/us/bo-loc" className="text-xs text-accent hover:underline">Lọc theo vùng giá →</Link>}>
        <p className="mb-3 text-xs leading-relaxed text-mute">
          Cổ phiếu S&amp;P 500 thanh khoản ≥ {usd(MIN_LIQ, 0)}/phiên đáng <b className="text-up">cân nhắc mua</b>: đang ở <b className="text-up">vùng đáy đã có tín hiệu bật lên</b>, hoặc <b className="text-up">gần đáy với cơ bản dài hạn tốt</b> (≥ 40 điểm, có thể mua dần); và <b className="text-up">công ty có lãi liên tục 8 quý nhưng đang giảm sâu</b> (gom dần). Các mã gần đáy còn lại chỉ nên theo dõi.
          cập nhật mỗi ngày sau khi phiên Mỹ đóng cửa (khoảng 4–5 giờ sáng giờ Việt Nam). Cùng bộ luật với thị trường VN, giá tính bằng USD.
          Mã vừa vào vùng (≤ 3 phiên) được xếp trước và gắn nhãn <b className="text-accent">Mới</b>; mã nằm trong vùng đã lâu xếp sau.
        </p>
        <ZoneTable rows={zoneRows} scanning={st.running} hrefBase="/us/" moreHref="/us/bo-loc" />
      </Panel>

      <Panel title="Bảng xếp hạng tín hiệu · S&P 500" right={
        <span className="text-xs text-mute">{st.running ? `Đang quét ${st.done}/${st.total}…` : updatedAt ? `${scores.length} mã · cập nhật ${vnTime(updatedAt)}` : ""} · <Link href="/us/bo-loc" className="text-accent hover:underline">Mở bộ lọc đầy đủ →</Link></span>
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

      <Panel title="Lịch báo cáo KQKD sắp tới" right={<Link href="/us/lich-bao-cao" className="text-xs text-accent hover:underline">Lịch đầy đủ & đánh giá nhận định · PREMIUM →</Link>}>
        {earnings.length === 0 ? <p className="text-sm text-mute">Không có báo cáo nào của S&amp;P 500 trong 2 tuần tới.</p> : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {earnings.map((e) => (
              <li key={e.id} className="flex items-baseline gap-2 border-b border-line/50 py-1.5 text-sm">
                <span className="num w-12 text-xs text-mute">{e.date.slice(8, 10)}/{e.date.slice(5, 7)}</span>
                <Link href={`/us/${e.code}`} className="w-14 font-semibold hover:text-accent">{e.code}</Link>
                <span className="min-w-0 flex-1 truncate text-xs text-mute">{e.name}</span>
                <span className="text-[11px] text-mute">{e.timing === "bmo" ? "Trước mở cửa" : e.timing === "amc" ? "Sau đóng cửa" : "Chưa rõ giờ"}</span>
              </li>
            ))}
          </ul>
        )}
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

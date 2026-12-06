import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import NewsFeed from "@/components/NewsFeed";
import ScanPanel from "@/components/ScanPanel";
import SeriesChart from "@/components/SeriesChart";
import TopList from "@/components/TopList";
import BottomTable, { type BottomRow } from "@/components/BottomTable";
import InfoButton from "@/components/InfoButton";
import { Panel, tone } from "@/components/ui";
import { BT_MIN, rankPicks, TABLE_MIN_CHARTER } from "@/lib/bottomPick";
import { CHEAP_POS, LOW_YEARS } from "@/lib/scoring/zone";
import { MIN_LISTED_YEARS, PROFIT_YEARS } from "@/lib/scoring/reputation";
import { listScores, type ScoreRow } from "@/lib/cache";
import { nf, pf, ty } from "@/lib/format";
import { canScan } from "@/lib/access";
import { getMarketNews } from "@/lib/news";
import { scanStatus } from "@/lib/scan";
import { shortCompany } from "@/lib/search";
import { getBars, getStockList } from "@/lib/providers";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export const dynamic = "force-dynamic";

const INDICES = [["VNINDEX", "VN-Index"], ["VN30", "VN30"], ["HNX", "HNX-Index"], ["UPCOM", "UPCoM-Index"]];
const MIN_LIQ = 5e9; // 5 tỷ/phiên

export default async function Home() {
  const newsP = getMarketNews().catch(() => ({ items: [], fetchedAt: Date.now(), failed: [] }));
  const idx = await Promise.all(INDICES.map(async ([s, n]) => ({ s, n, bars: (await getBars(s, 1).catch(() => [])).slice(-120) })));
  const news = await newsP;
  const stocks = await getStockList().catch(() => []);
  const companies = new Map(stocks.map((x) => [x.code, x.companyName]));
  const vn30 = new Set(stocks.filter((x) => x.indexCode === "VN30").map((x) => x.code));
  const scores = listScores();
  const liquid = scores.filter((s) => s.avg_value >= MIN_LIQ);
  const top = (arr: ScoreRow[], key: "short_score" | "long_score", dir: 1 | -1, signal: string) =>
    arr.filter((s) => (key === "short_score" ? s.short_signal : s.long_signal) === signal)
      .sort((a, b) => dir * (b[key] - a[key])).slice(0, 10);
  const scanning = scanStatus().running;
  const updatedAt = scores.length ? Math.max(...scores.map((s) => s.updated_at)) : null;
  // bottom fishing: reputable companies at the cheapest part of their multi-year range, whose BUY signal has worked
  const bottomRows: BottomRow[] = rankPicks(liquid).map((s) => ({
    code: s.code, company: shortCompany(companies.get(s.code) || s.name), close: s.close, changePct: s.change_pct, group: s.group,
    rangePos: s.range_pos ?? 0, aboveLow: s.above_low ?? 0, win10: s.bt_win10 ?? null, win20: s.bt_win20 ?? null,
    charter: s.charter ?? null, bounced: !!s.bounced, days: s.zone_days ?? null,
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

      <Panel title="Bắt đáy cổ phiếu uy tín" right={
        <InfoButton label="Cách lọc cổ phiếu uy tín" title="Cách lọc cổ phiếu uy tín">
          <div className="space-y-2">
            <p>Mỗi ngày sau phiên, lọc các mã đạt đủ 3 điều kiện:</p>
            <ol className="space-y-1">
              <li>(1) <b className="text-ink">Công ty lớn, uy tín</b>: vốn điều lệ ≥ {nf(TABLE_MIN_CHARTER / 1e9, 0)} tỷ, có lãi cả {PROFIT_YEARS} năm tài chính gần nhất và 4 quý gần nhất, niêm yết ≥ {MIN_LISTED_YEARS} năm.</li>
              <li>(2) <b className="text-ink">Giá thuộc vùng thấp nhất {LOW_YEARS} năm</b>: nằm trong {pf(CHEAP_POS, 0)} dưới cùng của biên giá {LOW_YEARS} năm.</li>
              <li>(3) <b className="text-ink">Backtest tốt</b>: tín hiệu BUY của chính mã này trong ~5 năm có tỷ lệ tăng giá sau 10 và 20 phiên trung bình ≥ {pf(BT_MIN, 0)}.</li>
            </ol>
            <p>Thanh khoản ≥ {ty(MIN_LIQ, 0)}/phiên.</p>
            <p><b className="text-ink">Thứ tự ưu tiên</b>: mã <b className="text-up">Cân nhắc mua</b> (đạt đủ 3 điều kiện, số thứ tự màu xanh) xếp trước, sau đó tới mã <b className="text-ink">Xem xét gom dần</b> (đạt (1) và (2) nhưng backtest chưa đạt (3)). Trong mỗi nhóm, mã gần đáy 3 năm nhất xếp trước.</p>
            <p>Đây là vùng gom dần (chia 2–3 lần), giá có thể còn giảm thêm; ưu tiên mã đã có tín hiệu bật lên. Công cụ tham khảo, không phải khuyến nghị đầu tư.</p>
          </div>
        </InfoButton>
      }>
        <BottomTable rows={bottomRows} scanning={scanning} />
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

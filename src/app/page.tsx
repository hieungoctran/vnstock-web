import { headers } from "next/headers";
import Link from "next/link";
import NewsFeed from "@/components/NewsFeed";
import ScanPanel from "@/components/ScanPanel";
import SeriesChart from "@/components/SeriesChart";
import TopList from "@/components/TopList";
import ZoneTable, { type ZoneRow } from "@/components/ZoneTable";
import zoneStats from "@/data/zone-backtest.json";
import { Panel, tone } from "@/components/ui";
import { rankZoneRows } from "@/lib/zoneRank";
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
  // buy candidates only (buy zone, near bottom with solid fundamentals, then the rest near bottom); VN30 first in each group
  const zoneRows: ZoneRow[] = rankZoneRows(liquid, (s) => vn30.has(s.code))
    .map((s) => ({
      code: s.code, company: shortCompany(companies.get(s.code) || s.name), close: s.close, changePct: s.change_pct,
      zone: s.zone!, zoneScore: s.zone_score ?? 0, shortSignal: s.short_signal, longScore: s.long_score, zoneDays: s.zone_days, reputable: !!s.reputable,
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
          Cổ phiếu đáng <b className="text-up">cân nhắc mua</b>: thanh khoản tốt, cơ bản dài hạn không âm, đang ở <b className="text-up">vùng đáy đã có tín hiệu bật lên</b>, hoặc <b className="text-up">gần đáy với cơ bản dài hạn tốt</b> (≥ 40 điểm, có thể mua dần); và <b className="text-up">công ty uy tín đang gần đáy hoặc giảm sâu</b> (VN30 hoặc vốn hóa ≥ 10.000 tỷ, có lãi liên tục 8 quý, niêm yết ≥ 3 năm: gom dần; với các công ty này điểm vùng ≤ −40 là Vùng mua luôn, không chờ tín hiệu bật lên). Mã giảm sâu của công ty không đạt các tiêu chí này bị loại; các mã gần đáy còn lại chỉ nên theo dõi. Cập nhật mỗi ngày sau phiên.
          Các công ty lớn (rổ VN30) được ưu tiên xếp trước.
          Kiểm chứng 2022–2026: sau khi vào vùng mua, giá tăng sau 20 phiên {pf(zs.up20, 0)} số lần (LN TB {pf(zs.avg20, 1, true)}), so với {pf(zb.up20, 0)} ({pf(zb.avg20, 1, true)}) nếu mua ngày bất kỳ.
          Mã vừa vào vùng (≤ 3 phiên) được xếp trước và gắn nhãn <b className="text-accent">Mới</b>; mã nằm trong vùng đã lâu xếp sau.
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

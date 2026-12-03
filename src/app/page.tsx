import { headers } from "next/headers";
import Link from "next/link";
import NewsFeed from "@/components/NewsFeed";
import ScanPanel from "@/components/ScanPanel";
import SeriesChart from "@/components/SeriesChart";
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

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {idx.map(({ s, n, bars }) => {
          const l = bars.at(-1), p = bars.at(-2);
          const chg = l && p ? l.close / p.close - 1 : 0;
          return (
            <div key={s} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-mute">{n}</span>
                <span className={`num text-sm ${tone(chg)}`}>{pf(chg, 2, true)}</span>
              </div>
              <div className="num mt-1 text-2xl font-semibold">{nf(l?.close)}</div>
              <div className="mt-2"><SeriesChart data={bars.map((b) => ({ time: b.time, value: b.close }))} kind="area" color={chg >= 0 ? "#22c55e" : "#ef4444"} height={70} /></div>
            </div>
          );
        })}
      </div>

      <Panel title="Bảng xếp hạng tín hiệu" right={<Link href="/bo-loc" className="text-xs text-accent hover:underline">Mở bộ lọc đầy đủ →</Link>}>
        <ScanPanel count={scores.length} updatedAt={updatedAt} allowScan={canScan(await headers())} />
        {scores.length === 0 ? (
          <p className="mt-4 text-sm text-mute">Chưa có dữ liệu xếp hạng. Chạy quét trên máy chủ để bắt đầu, hoặc tìm một mã ở ô tìm kiếm phía trên.</p>
        ) : (
          <div className="mt-5 grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <TopList title="Ngắn hạn: BUY mạnh nhất" rows={top(liquid, "short_score", 1, "BUY")} k="short_score" names={companies} scanning={scanning} />
            <TopList title="Ngắn hạn: SELL mạnh nhất" rows={top(liquid, "short_score", -1, "SELL")} k="short_score" names={companies} scanning={scanning} />
            <TopList title="Dài hạn: BUY mạnh nhất" rows={top(liquid, "long_score", 1, "BUY")} k="long_score" names={companies} scanning={scanning} />
            <TopList title="Dài hạn: SELL mạnh nhất" rows={top(liquid, "long_score", -1, "SELL")} k="long_score" names={companies} scanning={scanning} />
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

function TopList({ title, rows, k, names, scanning }: { title: string; rows: ScoreRow[]; k: "short_score" | "long_score"; names: Map<string, string>; scanning: boolean }) {
  return (
    <div className="min-w-0">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-mute">{title}</h4>
      {rows.length === 0 ? <p className="text-sm text-mute">{scanning ? "Đang quét, chưa có mã đủ điều kiện…" : "Không có mã nào."}</p> : (
        <table className="w-full table-fixed text-sm">
          <colgroup><col className="w-12" /><col /><col className="w-16" /><col className="w-16" /><col className="w-12" /></colgroup>
          <thead className="text-left text-[11px] text-mute">
            <tr><th className="pb-1 font-normal">Mã</th><th className="pb-1 font-normal">Công ty</th><th className="pb-1 text-right font-normal">Giá</th><th className="pb-1 text-right font-normal">+/−</th><th className="pb-1 text-right font-normal">Điểm</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const full = names.get(r.code) || r.name;
              return (
                <tr key={r.code} className="group border-t border-line/60">
                  <td className="py-1.5"><Link href={`/co-phieu/${r.code}`} className="font-semibold group-hover:text-accent">{r.code}</Link></td>
                  <td className="truncate pr-2 text-mute" title={full}>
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
    </div>
  );
}

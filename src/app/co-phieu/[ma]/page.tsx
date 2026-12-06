import Link from "next/link";
import { notFound } from "next/navigation";
import PriceChart from "@/components/PriceChart";
import SeriesChart from "@/components/SeriesChart";
import Tabs from "@/components/Tabs";
import WatchButton from "@/components/WatchButton";
import { CriteriaTable, GaugeCard, Verdict, VerdictCard, ZoneCard } from "@/components/StockVerdict";
import { currentUser } from "@/lib/auth";
import { isPremium, listWatch } from "@/lib/users";
import { VideoCard } from "@/components/YtVideos";
import { callsFor, listChannels, listVideos } from "@/lib/youtube";
import { getScore, listScores } from "@/lib/cache";
import type { Metadata } from "next";
import JsonLd from "@/components/JsonLd";
import { OG_IMAGE, stockDescription, stockJsonLd } from "@/lib/seo";
import { shortCompany } from "@/lib/search";
import { Gauge, Panel, SCORE_SEGMENTS, SignalBadge, Stat, tone, ZONE_SEGMENTS, ZoneBadge } from "@/components/ui";
import { analyze, type Analysis } from "@/lib/analyze";
import { dmy, nf, pf, ty } from "@/lib/format";
import { atr, bollinger, macd, rsi, sma } from "@/lib/indicators";
import { median } from "@/lib/indicators";
import { getStockBundle, getStockInfo } from "@/lib/providers";
import { FIN_ITEMS } from "@/lib/providers/vndirect";
import { persistScore } from "@/lib/scan";
import type { BacktestStats, FlowDay, ScoreResult, StockBundle } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ma: string }> }): Promise<Metadata> {
  const code = (await params).ma.toUpperCase();
  const info = await getStockInfo(code).catch(() => undefined);
  if (!info) return { title: code, robots: { index: false } };
  // "FPT - FPT" reads badly: fall back to the full company name when the short one is the ticker
  const short = shortCompany(info.companyName || info.shortName);
  const name = short.toUpperCase() === code && info.companyName ? info.companyName : short;
  const description = stockDescription(code, name, getScore(code));
  return {
    title: `${code} - ${name}: giá cổ phiếu, nhận định mua bán hôm nay`,
    description,
    alternates: { canonical: `/co-phieu/${code}` },
    openGraph: { title: `Cổ phiếu ${code} - ${name}`, description, url: `/co-phieu/${code}`, images: [OG_IMAGE] },
  };
}

export default async function StockPage({ params }: { params: Promise<{ ma: string }> }) {
  const { ma } = await params;
  const code = ma.toUpperCase();
  const b = await getStockBundle(code);
  if (!b) notFound();
  const a = analyze(b, { backtest: true });
  if (a) {
    try { persistScore(b, a); } catch { /* cache is best-effort */ }
  }
  const last = b.bars.at(-1);
  const user = await currentUser();
  const watch = { signedIn: !!user, watching: !!user && listWatch(user.id).includes(b.info.code) };
  // YouTube videos of the last 30 days with a call on this stock
  const ytVideos = listVideos({ code: b.info.code, since: Date.now() - 30 * 86400e3, limit: 5 });

  return (
    <div className="space-y-5">
      <JsonLd data={stockJsonLd(b.info.code, shortCompany(b.info.companyName || b.info.shortName), `/co-phieu/${b.info.code}`, b.info.floor, ["Thị trường VN", "/"])} />
      <Header b={b} a={a} watch={watch} />
      {!a ? (
        <Panel><p className="text-mute">Chưa đủ dữ liệu giá (cần ít nhất 60 phiên) để phân tích mã này.</p></Panel>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <Panel title="Biểu đồ giá (nghìn đồng, đã điều chỉnh)" right={<span className="text-xs text-mute">Cập nhật phiên {last ? dmy(new Date(last.time * 1000).toISOString()) : "—"}</span>}>
              <PriceChart symbol={b.info.code} bars={b.bars} />
            </Panel>
            <KeyStats b={b} />
          </div>
          <Tabs labels={["Nhận định", "Kỹ thuật", "Cơ bản", "Dòng tiền", "Tin tức & sự kiện"]}>
            <Verdict a={a} />
            <Technical b={b} a={a} />
            <Fundamental b={b} />
            <Flows b={b} />
            <NewsEvents b={b} />
          </Tabs>
          {ytVideos.length > 0 && <YtMentions code={b.info.code} videos={ytVideos} premium={isPremium(user)} zone={a.zone.zone} />}
        </>
      )}
    </div>
  );
}

function Header({ b, a, watch }: { b: StockBundle; a: Analysis | null; watch: { signedIn: boolean; watching: boolean } }) {
  const chg = a?.changePct ?? 0;
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="min-w-64 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{b.info.code}</h1>
          <span className="rounded border border-line px-1.5 py-0.5 text-xs text-mute">{b.info.floor}</span>
          {b.info.indexCode && <span className="rounded border border-accent/40 px-1.5 py-0.5 text-xs text-accent">{b.info.indexCode}</span>}
          {b.info.industry && <span className="rounded bg-panel-2 px-1.5 py-0.5 text-xs text-mute">{b.info.industry}</span>}
        </div>
        <p className="mt-1 text-sm text-mute">{b.info.companyName}</p>
        {a && (
          <div className="mt-3 flex items-baseline gap-3">
            <span className="num text-3xl font-semibold">{nf(a.close)}</span>
            <span className={`num text-lg ${tone(chg)}`}>{pf(chg, 2, true)}</span>
          </div>
        )}
        <div className="mt-3"><WatchButton code={b.info.code} {...watch} /></div>
      </div>
      {a && (
        <div className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:gap-2.5">
          <VerdictCard title="Ngắn hạn · 1–4 tuần" r={a.short} />
          <VerdictCard title="Dài hạn · 6–12 tháng+" r={a.long} />
          <ZoneCard z={a.zone} />
        </div>
      )}
    </div>
  );
}

function KeyStats({ b }: { b: StockBundle }) {
  const R = (k: string) => b.ratios[k]?.value;
  const yr = b.bars.slice(-250);
  const hi52 = Math.max(...yr.map((x) => x.high)), lo52 = Math.min(...yr.map((x) => x.low));
  const rows: [string, string][] = [
    ["Vốn hóa", ty(R("MARKETCAP"), 0)],
    ["P/E", nf(R("PRICE_TO_EARNINGS"), 1)],
    ["P/B", nf(R("PRICE_TO_BOOK"), 2)],
    ["P/S", nf(R("PRICE_TO_SALES"), 2)],
    ["EPS 4 quý (đ)", nf(R("EPS_TR"), 0)],
    ["BVPS (đ)", nf(R("BVPS_CR"), 0)],
    ["ROE", pf(R("ROAE_TR_AVG5Q"))],
    ["ROA", pf(R("ROAA_TR_AVG5Q"))],
    ["Tỷ suất cổ tức", pf(R("DIVIDEND_YIELD"))],
    ["Beta", nf(R("BETA"), 2)],
    ["Cao/thấp 52 tuần", `${nf(hi52)} / ${nf(lo52)}`],
    ["KLTB 10 phiên", nf(R("NMVOLUME_AVG_CR_10D"), 0)],
    ["SLCP lưu hành", nf(R("OUTSTANDING_SHARES"), 0)],
    ["Free float", pf(R("FREEFLOAT"))],
    ["Sở hữu nước ngoài", pf(R("FOREIGN_OWNERSHIP"))],
  ];
  return (
    <Panel title="Chỉ số chính">
      <dl className="space-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 border-b border-line/50 pb-1.5 last:border-0">
            <dt className="text-mute">{k}</dt><dd className="num font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Technical({ b, a }: { b: StockBundle; a: Analysis }) {
  const close = b.bars.map((x) => x.close);
  const i = close.length - 1;
  const m = macd(close), bb = bollinger(close), r = rsi(close);
  const at = atr(b.bars.map((x) => x.high), b.bars.map((x) => x.low), close);
  const ma = (n: number) => sma(close, n)[i];
  const ret = (n: number) => (i >= n ? close[i] / close[i - n] - 1 : NaN);
  const rows: [string, string, string?][] = [
    ["MA20", nf(ma(20)), close[i] > ma(20) ? "Giá trên" : "Giá dưới"],
    ["MA50", nf(ma(50)), close[i] > ma(50) ? "Giá trên" : "Giá dưới"],
    ["MA200", nf(ma(200)), close[i] > ma(200) ? "Giá trên" : "Giá dưới"],
    ["RSI(14)", nf(r[i], 1), r[i] >= 70 ? "Quá mua" : r[i] <= 30 ? "Quá bán" : "Trung tính"],
    ["MACD / Signal", `${nf(m.line[i], 3)} / ${nf(m.signal[i], 3)}`, m.hist[i] > 0 ? "MACD trên signal" : "MACD dưới signal"],
    ["Bollinger (20,2)", `${nf(bb.lower[i])} – ${nf(bb.upper[i])}`, `Độ rộng ${pf(bb.width[i])}`],
    ["ATR(14)", nf(at[i]), pf(at[i] / close[i])],
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Chỉ báo kỹ thuật">
        <table className="w-full text-sm">
          <tbody>
            {rows.map(([k, v, n]) => (
              <tr key={k} className="border-t border-line/60 first:border-0">
                <td className="py-2 text-mute">{k}</td><td className="num py-2 text-right font-medium">{v}</td><td className="py-2 pl-4 text-mute">{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Hiệu suất giá">
        <div className="grid grid-cols-3 gap-4">
          {[["1 tuần", 5], ["1 tháng", 21], ["3 tháng", 63], ["6 tháng", 126], ["1 năm", 250], ["3 năm", 750]].map(([l, n]) => (
            <Stat key={l as string} label={l as string} value={pf(ret(n as number), 1, true)} tone={ret(n as number) >= 0 ? "up" : "down"} />
          ))}
        </div>
        <div className="mt-4 text-xs text-mute">Giá trị giao dịch TB 20 phiên: <span className="num text-ink">{ty(a.avgValue20)}</span></div>
      </Panel>
    </div>
  );
}

function Fundamental({ b }: { b: StockBundle }) {
  const q = b.financials.slice(-8);
  const peMed = median(b.peHistory.map((x) => x.value).filter((x) => x > 0 && x < 200));
  const pbMed = median(b.pbHistory.map((x) => x.value).filter((x) => x > 0 && x < 50));
  const qLabel = (d: string) => { const [y, mo] = d.split("-"); return `Q${Math.ceil(+mo / 3)}/${y.slice(2)}`; };
  const items = Object.entries(FIN_ITEMS).filter(([k]) => q.some((x) => x.items[k] !== undefined));
  return (
    <div className="space-y-5">
      <Panel title="Kết quả kinh doanh & cân đối theo quý (tỷ đồng)">
        {q.length === 0 ? <p className="text-sm text-mute">Chưa có dữ liệu BCTC.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-mute">
                <tr><th className="py-1.5 text-left">Khoản mục</th>{q.map((x) => <th key={x.fiscalDate} className="px-2 text-right">{qLabel(x.fiscalDate)}</th>)}</tr>
              </thead>
              <tbody>
                {items.map(([k, label]) => (
                  <tr key={k} className="border-t border-line/60">
                    <td className="py-1.5 whitespace-nowrap text-mute">{label}</td>
                    {q.map((x) => {
                      const v = x.items[k];
                      return <td key={x.fiscalDate} className="num px-2 text-right">{v === undefined ? "—" : k === "23001" ? nf(v, 0) : nf(v / 1e9, 0)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="LNST công ty mẹ theo quý (tỷ đồng)">
          <SeriesChart data={b.financials.filter((x) => x.items["23000"] !== undefined).map((x) => ({ time: x.fiscalDate, value: x.items["23000"] / 1e9 }))} />
        </Panel>
        <Panel title="EPS 4 quý gần nhất (đồng)">
          <SeriesChart data={b.epsHistory.map((x) => ({ time: x.date, value: x.value }))} kind="area" color="#60a5fa" />
        </Panel>
        <Panel title={`P/E 5 năm (trung vị ${nf(peMed, 1)})`}>
          <SeriesChart data={b.peHistory.filter((x) => x.value > 0 && x.value < 200).map((x) => ({ time: x.date, value: x.value }))} kind="line" color="#f59e0b" bands={Number.isFinite(peMed) ? [peMed] : []} />
        </Panel>
        <Panel title={`P/B 5 năm (trung vị ${nf(pbMed, 2)})`}>
          <SeriesChart data={b.pbHistory.filter((x) => x.value > 0 && x.value < 50).map((x) => ({ time: x.date, value: x.value }))} kind="line" color="#c084fc" bands={Number.isFinite(pbMed) ? [pbMed] : []} />
        </Panel>
      </div>
      {b.industryMedian && (
        <p className="text-xs text-mute">Trung vị ngành {b.industryMedian.name}: P/E {nf(b.industryMedian.pe, 1)}, P/B {nf(b.industryMedian.pb, 2)} (từ các mã đã quét).</p>
      )}
    </div>
  );
}

function sumLast(f: FlowDay[], n: number) {
  return f.slice(-n).reduce((a, x) => a + x.netVal, 0);
}

function FlowPanel({ title, f, room }: { title: string; f: FlowDay[]; room?: number }) {
  let cum = 0;
  const cumData = f.map((x) => ({ time: x.date, value: (cum += x.netVal) / 1e9 }));
  return (
    <Panel title={title}>
      {f.length === 0 ? <p className="text-sm text-mute">Không có dữ liệu.</p> : (
        <>
          <div className="mb-4 grid grid-cols-4 gap-3">
            {[5, 20, 60, 120].map((n) => {
              const v = sumLast(f, n);
              return <Stat key={n} label={`Ròng ${n} phiên`} value={ty(v)} tone={v >= 0 ? "up" : "down"} />;
            })}
          </div>
          <div className="text-xs text-mute">Mua/bán ròng mỗi phiên (tỷ đồng)</div>
          <SeriesChart data={f.map((x) => ({ time: x.date, value: x.netVal / 1e9 }))} height={180} />
          <div className="mt-3 text-xs text-mute">Lũy kế (tỷ đồng)</div>
          <SeriesChart data={cumData} kind="area" color="#60a5fa" height={140} />
          {room !== undefined && <div className="mt-3 text-xs text-mute">Room ngoại còn lại: <span className="num text-ink">{nf(room, 0)} cp</span></div>}
        </>
      )}
    </Panel>
  );
}

function Flows({ b }: { b: StockBundle }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <FlowPanel title="Khối ngoại" f={b.foreign} room={b.foreign.at(-1)?.currentRoom} />
      <FlowPanel title="Tự doanh công ty chứng khoán" f={b.proprietary} />
    </div>
  );
}

const NEWS_TYPE: Record<string, string> = {
  company_news: "Tin doanh nghiệp", company_report: "Báo cáo phân tích", disclosure: "Công bố thông tin",
  international_news: "Vĩ mô", market_news: "Thị trường", dividend: "Cổ tức", analysis: "Phân tích",
};

function NewsEvents({ b }: { b: StockBundle }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <Panel title="Tin tức">
        {b.news.length === 0 ? <p className="text-sm text-mute">Không có tin.</p> : (
          <ul className="divide-y divide-line/60">
            {b.news.map((n) => (
              <li key={n.id} className="py-3">
                <div className="flex gap-2 text-xs text-mute">
                  <span>{dmy(n.date)} {n.time?.slice(0, 5)}</span>
                  <span className="rounded bg-panel-2 px-1.5">{NEWS_TYPE[n.type] ?? n.type}</span>
                  {n.source && <span>{n.source}</span>}
                </div>
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="mt-1 block font-medium hover:text-accent">{n.title}</a>
                {n.abstract && <p className="mt-1 line-clamp-2 text-sm text-mute">{n.abstract}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Sự kiện doanh nghiệp">
        {b.events.length === 0 ? <p className="text-sm text-mute">Không có sự kiện.</p> : (
          <ul className="space-y-3 text-sm">
            {b.events.map((e) => (
              <li key={e.id} className="rounded-lg border border-line/60 p-3">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{e.typeDesc}</span>
                  <span className="text-xs text-mute">{dmy(e.disclosureDate)}</span>
                </div>
                <p className="mt-1 text-mute">{e.note}</p>
                {(e.effectiveDate || e.actualDate) && (
                  <p className="mt-1 text-xs text-mute">
                    {e.effectiveDate && <>GDKHQ/hiệu lực: {dmy(e.effectiveDate)} </>}
                    {e.actualDate && <>· Thực hiện: {dmy(e.actualDate)}</>}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <p className="text-xs text-mute lg:col-span-2">
        <Link href={`https://dstock.vndirect.com.vn/tong-quan/${b.info.code}`} target="_blank" className="hover:text-accent">Xem thêm trên VNDirect dstock ↗</Link>
      </p>
    </div>
  );
}

/** "YouTuber nhắc gần đây": the calls on this stock in recent videos (Premium; others see how many there are). */
function YtMentions({ code, videos, premium, zone }: { code: string; videos: ReturnType<typeof listVideos>; premium: boolean; zone: string }) {
  const names = new Map(listChannels().map((c) => [c.channel_id, c.title]));
  const calls = callsFor(videos.map((v) => v.video_id));
  return (
    <Panel title={`YouTuber nhắc ${code} trong 30 ngày qua`} right={<Link href={`/youtuber?ma=${code}`} className="text-xs text-accent hover:underline">Xem tất cả →</Link>}>
      {premium ? (
        <div className="space-y-3">
          {videos.map((v) => <VideoCard key={v.video_id} v={v} channel={names.get(v.channel_id) ?? ""} calls={calls.filter((c) => c.video_id === v.video_id)} premium zones={new Map(listScores().map((s) => [s.code, s.code === code ? zone : s.zone]))} highlight={code} />)}
        </div>
      ) : (
        <p className="text-sm text-mute">🔒 {videos.length} video của các kênh phân tích chứng khoán có nhận định về {code}. <Link href="/youtuber" className="text-accent hover:underline">Tính năng Premium →</Link></p>
      )}
    </Panel>
  );
}

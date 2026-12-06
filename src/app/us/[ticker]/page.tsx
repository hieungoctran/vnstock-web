// US stock page: same template as the Vietnamese one (gauges, chart, verdict tabs), prices in USD.
import Link from "next/link";
import { notFound } from "next/navigation";
import PriceChart from "@/components/PriceChart";
import SeriesChart from "@/components/SeriesChart";
import Tabs from "@/components/Tabs";
import WatchButton from "@/components/WatchButton";
import { currentUser } from "@/lib/auth";
import { listWatch } from "@/lib/users";
import { usKey } from "@/lib/watchKey";
import { Verdict, VerdictCard, ZoneCard } from "@/components/StockVerdict";
import { Panel, Stat, tone } from "@/components/ui";
import { analyze, type Analysis } from "@/lib/analyze";
import { dmy, nf, pf, usd } from "@/lib/format";
import { atr, bollinger, macd, rsi, sma } from "@/lib/indicators";
import { getUsBundle, getUsScore, getUsStock, persistUsScore } from "@/lib/us";
import type { Metadata } from "next";
import JsonLd from "@/components/JsonLd";
import { OG_IMAGE, stockDescription, stockJsonLd } from "@/lib/seo";
import { getUsTickerNews } from "@/lib/us/news";
import { nextEarnings } from "@/lib/us/earnings";
import type { StockBundle } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ticker: string }> }): Promise<Metadata> {
  const code = decodeURIComponent((await params).ticker).toUpperCase();
  const s = getUsStock(code);
  if (!s) return { title: `${code} (US)`, robots: { index: false } };
  const description = stockDescription(code, s.name, getUsScore(code), true);
  return {
    title: `${code} (${s.name}): giá cổ phiếu Mỹ, nhận định hôm nay`,
    description,
    alternates: { canonical: `/us/${code}` },
    openGraph: { title: `Cổ phiếu ${code} - ${s.name}`, description, url: `/us/${code}`, images: [OG_IMAGE] },
  };
}

const $ = (x: number | null | undefined, d = 2) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `$${x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d })}`;

export default async function UsStockPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  const b = await getUsBundle(decodeURIComponent(ticker)).catch(() => null);
  if (!b) notFound();
  const newsP = getUsTickerNews(b.info.code).catch(() => []);
  const a = analyze(b, { backtest: true });
  if (a) {
    try { persistUsScore(b, a); } catch { /* cache is best-effort */ }
  }
  const last = b.bars.at(-1);
  const news = await newsP;
  const user = await currentUser();
  const nextReport = nextEarnings(b.info.code);
  const watch = { signedIn: !!user, watching: !!user && listWatch(user.id).includes(usKey(b.info.code)) };

  return (
    <div className="space-y-5">
      <JsonLd data={stockJsonLd(b.info.code, b.info.companyName, `/us/${b.info.code}`, b.info.floor, ["Thị trường US", "/us"])} />
      <Header b={b} a={a} watch={watch} />
      {nextReport && (
        <Link href={`/us/lich-bao-cao?ma=${b.info.code}`} className="flex flex-wrap items-center gap-x-2 rounded-xl border border-accent/30 bg-accent/5 px-4 py-2 text-sm hover:bg-accent/10">
          <span>📅 Báo cáo KQKD <b>{nextReport.date.slice(8, 10)}/{nextReport.date.slice(5, 7)}</b> · {nextReport.timing === "bmo" ? "trước giờ mở cửa" : nextReport.timing === "amc" ? "sau giờ đóng cửa" : "chưa rõ giờ"}</span>
          {nextReport.eps_forecast != null && <span className="text-mute">· EPS dự báo ${nextReport.eps_forecast.toFixed(2)}</span>}
          <span className="ml-auto text-xs text-accent">Nhận định & lịch sử các kỳ →</span>
        </Link>
      )}
      {!a ? (
        <Panel><p className="text-mute">Chưa đủ dữ liệu giá (cần ít nhất 60 phiên) để phân tích mã này.</p></Panel>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <Panel title="Biểu đồ giá (USD, đã điều chỉnh)" right={<span className="text-xs text-mute">Phiên {last ? dmy(new Date(last.time * 1000).toISOString()) : "—"} (giờ Mỹ)</span>}>
              <PriceChart symbol={b.info.code} bars={b.bars} market="us" />
            </Panel>
            <KeyStats b={b} />
          </div>
          <Tabs labels={["Nhận định", "Kỹ thuật", "Cơ bản", "Tin tức"]}>
            <Verdict a={a} us />
            <Technical b={b} a={a} />
            <Fundamental b={b} />
            <News items={news} />
          </Tabs>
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
          <span className="rounded border border-accent/40 px-1.5 py-0.5 text-xs text-accent">S&amp;P 500</span>
          {b.info.industry && <span className="rounded bg-panel-2 px-1.5 py-0.5 text-xs text-mute">{b.info.industry}</span>}
        </div>
        <p className="mt-1 text-sm text-mute">{b.info.companyName}</p>
        {a && (
          <div className="mt-3 flex items-baseline gap-3">
            <span className="num text-3xl font-semibold">{$(a.close)}</span>
            <span className={`num text-lg ${tone(chg)}`}>{pf(chg, 2, true)}</span>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3"><WatchButton code={usKey(b.info.code)} {...watch} /><Link href="/us" className="text-xs text-accent hover:underline">← Thị trường US</Link></div>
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
  const vol10 = b.bars.slice(-10).reduce((s, x) => s + x.volume, 0) / Math.min(10, b.bars.length);
  const rows: [string, string][] = [
    ["Vốn hóa", usd(R("MARKETCAP"))],
    ["P/E (4 quý)", nf(R("PRICE_TO_EARNINGS"), 1)],
    ["P/B", nf(R("PRICE_TO_BOOK"), 2)],
    ["P/S", nf(R("PRICE_TO_SALES"), 2)],
    ["EPS 4 quý", $(R("EPS_TR"))],
    ["BVPS", $(R("BVPS_CR"))],
    ["ROE (4 quý)", pf(R("ROAE_TR_AVG5Q"))],
    ["Tỷ suất cổ tức", pf(R("DIVIDEND_YIELD"), 2)],
    ["Cao/thấp 52 tuần", `${$(hi52)} / ${$(lo52)}`],
    ["KLTB 10 phiên", nf(vol10, 0)],
    ["SLCP lưu hành", nf(R("OUTSTANDING_SHARES"), 0)],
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
    ["MA20", $(ma(20)), close[i] > ma(20) ? "Giá trên" : "Giá dưới"],
    ["MA50", $(ma(50)), close[i] > ma(50) ? "Giá trên" : "Giá dưới"],
    ["MA200", $(ma(200)), close[i] > ma(200) ? "Giá trên" : "Giá dưới"],
    ["RSI(14)", nf(r[i], 1), r[i] >= 70 ? "Quá mua" : r[i] <= 30 ? "Quá bán" : "Trung tính"],
    ["MACD / Signal", `${nf(m.line[i], 3)} / ${nf(m.signal[i], 3)}`, m.hist[i] > 0 ? "MACD trên signal" : "MACD dưới signal"],
    ["Bollinger (20,2)", `${$(bb.lower[i])} – ${$(bb.upper[i])}`, `Độ rộng ${pf(bb.width[i])}`],
    ["ATR(14)", $(at[i]), pf(at[i] / close[i])],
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
          {([["1 tuần", 5], ["1 tháng", 21], ["3 tháng", 63], ["6 tháng", 126], ["1 năm", 250], ["3 năm", 750]] as [string, number][]).map(([l, n]) => (
            <Stat key={l} label={l} value={pf(ret(n), 1, true)} tone={ret(n) >= 0 ? "up" : "down"} />
          ))}
        </div>
        <div className="mt-4 text-xs text-mute">Giá trị giao dịch TB 20 phiên: <span className="num text-ink">{usd(a.avgValue20 / 1000)}</span></div>
      </Panel>
    </div>
  );
}

function Fundamental({ b }: { b: StockBundle }) {
  const q = b.financials.slice(-8).reverse();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Kết quả theo quý (USD)">
        {q.length === 0 ? <p className="text-sm text-mute">Chưa có dữ liệu báo cáo tài chính.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-mute">
                <tr><th className="py-1.5">Quý</th><th className="text-right">Doanh thu</th><th className="text-right">Lợi nhuận</th><th className="text-right">Nợ phải trả</th><th className="text-right">Vốn chủ</th></tr>
              </thead>
              <tbody>
                {q.map((f) => (
                  <tr key={f.fiscalDate} className="border-t border-line/60">
                    <td className="py-1.5">{dmy(f.fiscalDate)}</td>
                    <td className="num text-right">{usd(f.items.REV)}</td>
                    <td className={`num text-right ${tone(f.items["23000"] ?? 0)}`}>{usd(f.items["23000"])}</td>
                    <td className="num text-right">{usd(f.items["13000"])}</td>
                    <td className="num text-right">{usd(f.items["14000"])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-mute">Nguồn: Yahoo Finance (báo cáo nộp SEC). Lợi nhuận: lợi nhuận ròng.</p>
      </Panel>
      <div className="space-y-5">
        <Panel title="EPS 4 quý gần nhất (pha loãng, USD)">
          {b.epsHistory.length < 2 ? <p className="text-sm text-mute">Chưa đủ dữ liệu.</p> : (
            <SeriesChart data={b.epsHistory.map((e) => ({ time: Math.floor(Date.parse(e.date) / 1000), value: e.value }))} kind="line" height={180} />
          )}
        </Panel>
        <Panel title="P/E lịch sử (tại ngày báo cáo)">
          {b.peHistory.length < 2 ? <p className="text-sm text-mute">Chưa đủ dữ liệu.</p> : (
            <SeriesChart data={b.peHistory.map((e) => ({ time: Math.floor(Date.parse(e.date) / 1000), value: +e.value.toFixed(1) }))} kind="line" height={180} />
          )}
        </Panel>
      </div>
    </div>
  );
}

function News({ items }: { items: { title: string; link: string; ts: number; source: string }[] }) {
  return (
    <Panel title="Tin tức về mã (tiếng Anh)">
      {items.length === 0 ? <p className="text-sm text-mute">Chưa có tin.</p> : (
        <ul className="divide-y divide-line/60">
          {items.map((n) => (
            <li key={n.link} className="py-2">
              <a href={n.link} target="_blank" rel="noopener noreferrer" className="text-sm hover:text-accent">{n.title}</a>
              <div className="mt-0.5 text-[11px] text-mute">{n.source} · {new Date(n.ts).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}</div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

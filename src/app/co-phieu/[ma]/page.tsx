import Link from "next/link";
import { notFound } from "next/navigation";
import PriceChart from "@/components/PriceChart";
import SeriesChart from "@/components/SeriesChart";
import Tabs from "@/components/Tabs";
import WatchButton from "@/components/WatchButton";
import { currentUser } from "@/lib/auth";
import { listWatch } from "@/lib/users";
import { Gauge, Panel, SCORE_SEGMENTS, SignalBadge, Stat, tone, ZONE_SEGMENTS, ZoneBadge } from "@/components/ui";
import zoneStats from "@/data/zone-backtest.json";
import { ZONE_NOTE, type ZoneResult } from "@/lib/scoring/zone";
import { analyze, type Analysis } from "@/lib/analyze";
import { dmy, nf, pf, ty } from "@/lib/format";
import { atr, bollinger, macd, rsi, sma } from "@/lib/indicators";
import { median } from "@/lib/indicators";
import { getStockBundle } from "@/lib/providers";
import { FIN_ITEMS } from "@/lib/providers/vndirect";
import { persistScore } from "@/lib/scan";
import type { BacktestStats, FlowDay, ScoreResult, StockBundle } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ma: string }> }) {
  const { ma } = await params;
  return { title: `${ma.toUpperCase()} — VN Stock Lens` };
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

  return (
    <div className="space-y-5">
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

function ZoneCard({ z }: { z: ZoneResult }) {
  return (
    <GaugeCard title="Vùng giá · đáy / đỉnh" badge={<ZoneBadge zone={z.zone} size="sm" />} note={ZONE_NOTE[z.zone]}>
      <Gauge value={z.extremity} segments={ZONE_SEGMENTS} label="Vùng giá" minLabel="Đáy" maxLabel="Đỉnh" />
    </GaugeCard>
  );
}

function GaugeCard({ title, badge, note, children }: { title: string; badge: React.ReactNode; note: string; children: React.ReactNode }) {
  return (
    <div className="flex w-full min-w-0 flex-col items-center rounded-xl border border-line bg-panel px-1.5 pb-2 pt-2 sm:w-44 sm:px-3 sm:pb-2.5 sm:pt-2.5">
      <div className="w-full text-center text-[10px] leading-tight text-mute sm:text-left sm:text-[11px]">{title}</div>
      <div className="mt-0.5 w-full max-w-[140px]">{children}</div>
      <div className="mt-1.5">{badge}</div>
      <div className="mt-1 hidden text-center text-[10px] leading-snug text-mute sm:block">{note}</div>
    </div>
  );
}

/** -100 (bottom, green) .. +100 (top, red) with the threshold marks. */
function ZoneBar({ value }: { value: number }) {
  const x = (Math.max(-100, Math.min(100, value)) + 100) / 2;
  return (
    <div className="relative h-2 rounded bg-gradient-to-r from-up/70 via-panel-2 to-down/70">
      <span className="absolute inset-y-0 left-1/4 w-px bg-bg/80" />
      <span className="absolute inset-y-0 left-3/4 w-px bg-bg/80" />
      <span className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-ink shadow" style={{ left: `${x}%` }} />
    </div>
  );
}

function VerdictCard({ title, r }: { title: string; r: ScoreResult }) {
  return (
    <GaugeCard title={title} badge={<SignalBadge signal={r.signal} size="sm" short />} note={`Độ phủ dữ liệu ${Math.round(r.coverage * 100)}%`}>
      <Gauge value={r.score} segments={SCORE_SEGMENTS} label={title} />
    </GaugeCard>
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

/** `neutral`: points are a position (low/high), not good/bad, so they are not coloured red/green. */
function CriteriaTable({ r, neutral = false }: { r: ScoreResult; neutral?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-mute">
          <tr><th className="py-1.5 pr-2">Tiêu chí</th><th className="pr-2">Giá trị</th><th className="pr-2 text-right">Điểm</th><th>Giải thích</th></tr>
        </thead>
        <tbody>
          {r.criteria.map((c) => (
            <tr key={c.name} className="border-t border-line/60 align-top">
              <td className="py-2 pr-2"><div className="text-[11px] text-mute">{c.group}</div>{c.name}</td>
              <td className="num py-2 pr-2 whitespace-nowrap">{c.value}</td>
              <td className={`num py-2 pr-2 text-right font-semibold whitespace-nowrap ${neutral ? "text-ink" : tone(c.points)}`}>{c.points > 0 ? "+" : ""}{c.points}<span className="font-normal text-mute">/{c.max}</span></td>
              <td className="py-2 text-mute">{c.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BacktestTable({ stats }: { stats: BacktestStats[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-mute">
        <tr><th className="py-1">Nắm giữ</th><th>Tín hiệu</th><th className="text-right">Số lần</th><th className="text-right">Tỷ lệ đúng</th><th className="text-right">LN TB</th></tr>
      </thead>
      <tbody>
        {stats.flatMap((s) => [
          <tr key={`${s.horizon}b`} className="border-t border-line/60">
            <td className="py-1.5" rowSpan={3}>{s.horizon} phiên</td><td><SignalBadge signal="BUY" size="sm" /></td>
            <td className="num text-right">{s.buy.count}</td><td className={`num text-right ${s.buy.winRate >= 0.55 ? "text-up" : s.buy.winRate < 0.45 ? "text-down" : ""}`}>{pf(s.buy.winRate, 0)}</td>
            <td className={`num text-right ${tone(s.buy.avgReturn)}`}>{pf(s.buy.avgReturn, 1, true)}</td>
          </tr>,
          <tr key={`${s.horizon}s`}>
            <td><SignalBadge signal="SELL" size="sm" /></td>
            <td className="num text-right">{s.sell.count}</td><td className={`num text-right ${s.sell.winRate >= 0.55 ? "text-up" : s.sell.winRate < 0.45 ? "text-down" : ""}`}>{pf(s.sell.winRate, 0)}</td>
            <td className={`num text-right ${tone(-s.sell.avgReturn)}`}>{pf(s.sell.avgReturn, 1, true)}</td>
          </tr>,
          <tr key={`${s.horizon}a`} className="text-mute">
            <td className="text-xs">Mọi phiên</td><td /><td /><td className="num text-right">{pf(s.baseline.avgReturn, 1, true)}</td>
          </tr>,
        ])}
      </tbody>
    </table>
  );
}

function Verdict({ a }: { a: Analysis }) {
  const p = a.plan;
  return (
    <div className="space-y-5">
    <ZonePanel z={a.zone} />
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <Panel title="Ngắn hạn (1–4 tuần): chấm điểm kỹ thuật" right={<SignalBadge signal={a.short.signal} />}>
          <CriteriaTable r={a.short} />
          <p className="mt-3 text-xs text-mute">Tổng điểm quy về thang −100…+100. ≥ +40: BUY, ≤ −40: SELL, ở giữa: THEO DÕI.</p>
        </Panel>
        {p && (
          <Panel title="Kế hoạch tham khảo (theo ATR 14)">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Vùng mua" value={`${nf(p.entryLow)} – ${nf(p.entryHigh)}`} />
              <Stat label="Cắt lỗ (−2 ATR)" value={nf(p.stopLoss)} tone="down" />
              <Stat label="Mục tiêu (+4 ATR)" value={nf(p.target)} tone="up" />
              <Stat label="ATR(14)" value={`${nf(p.atr)} (${pf(p.atr / a.close)})`} />
            </div>
            <p className="mt-3 text-xs text-mute">
              {a.short.signal === "SELL"
                ? "Tín hiệu SELL: cân nhắc hạ tỷ trọng nếu đang nắm giữ; chưa nên mở vị thế mới."
                : a.short.signal === "BUY"
                ? "Chỉ áp dụng khi tín hiệu BUY; tỷ lệ lợi nhuận/rủi ro 2:1."
                : "Đang THEO DÕI: chờ điểm số vượt +40 trước khi dùng kế hoạch này."}
            </p>
          </Panel>
        )}
        <Panel title="Kiểm chứng lịch sử (backtest ~5 năm)">
          <BacktestTable stats={a.backtest} />
          <p className="mt-3 text-xs text-mute">
            Chạy lại đúng luật chấm điểm ngắn hạn trên dữ liệu quá khứ của mã này. &quot;Tỷ lệ đúng&quot; là tỷ lệ giá tăng sau BUY, hoặc giảm sau SELL.
            Dưới ~55% nghĩa là tín hiệu không tốt hơn may rủi. Dữ liệu khối ngoại chỉ có ~120 phiên gần nhất nên phần lớn lịch sử không có tiêu chí này.
          </p>
        </Panel>
      </div>
      <div className="space-y-5">
        <Panel title="Dài hạn (6–12 tháng+): định giá, chất lượng, tăng trưởng" right={<SignalBadge signal={a.long.signal} />}>
          <CriteriaTable r={a.long} />
        </Panel>
        <Panel title="Điểm ngắn hạn 1 năm qua">
          <SeriesChart data={a.shortHistory.map((h) => ({ time: h.time, value: h.score }))} kind="line" bands={[40, -40]} height={220} />
        </Panel>
      </div>
    </div>
    </div>
  );
}

const ZONE_ROWS: [string, string][] = [
  ["BUY_ZONE", "Vùng mua (đáy đã xác nhận)"],
  ["NEAR_BOTTOM", "Gần đáy (chưa xác nhận)"],
  ["SELL_ZONE", "Vùng bán (đỉnh đã xác nhận)"],
  ["NEAR_TOP", "Gần đỉnh (chưa xác nhận)"],
];

function ZonePanel({ z }: { z: ZoneResult }) {
  const S = zoneStats as unknown as { generatedAt: string; stocks: number; baseline: { up20: number; avg20: number; up60: number; avg60: number }; zones: Record<string, { events: number; up20: number; avg20: number; up60: number; avg60: number } | null> };
  const trendLabel = { UP: "Xu hướng tăng (giá & MA50 trên MA200)", DOWN: "Xu hướng giảm (giá & MA50 dưới MA200)", SIDEWAYS: "Đi ngang / chưa rõ xu hướng" }[z.trend];
  return (
    <Panel title="Vùng giá: có nên mua / bán lúc này?" right={<ZoneBadge zone={z.zone} />}>
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-panel-2/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <ZoneBadge zone={z.zone} size="lg" />
              <span className="text-sm text-mute">{trendLabel}</span>
            </div>
            <p className="mt-2 text-sm">{z.advice}</p>
            {z.confirmations.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-mute">{z.confirmations.map((c) => <li key={c}>{c}</li>)}</ul>
            )}
            <div className="mt-3"><ZoneBar value={z.extremity} /></div>
            <div className="mt-1 flex justify-between text-[10px] text-mute"><span>−100 · đáy</span><span>trung tính</span><span>đỉnh · +100</span></div>
          </div>
          <CriteriaTable neutral r={{ score: z.extremity, signal: "HOLD", criteria: z.criteria, coverage: 1 }} />
          <p className="text-xs text-mute">Điểm âm: giá đang thấp so với lịch sử gần (quá bán); dương: đang cao (quá mua). ≤ −50 là vùng đáy, ≥ +50 là vùng đỉnh. &quot;Đã xác nhận&quot; khi 3 phiên gần nhất có tín hiệu đảo chiều (RSI vượt lại 30/70, 2 phiên liên tiếp cùng chiều qua MA5, hoặc phiên khối lượng lớn). Mã có điểm dài hạn âm sẽ không được gắn &quot;Vùng mua&quot;.</p>
        </div>
        <div>
          <h4 className="mb-2 text-sm font-semibold">Kiểm chứng trên toàn thị trường</h4>
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] text-mute">
              <tr><th className="py-1 font-normal">Trạng thái</th><th className="text-right font-normal">Số lần</th><th className="text-right font-normal">Tăng sau 20 phiên</th><th className="text-right font-normal">LN TB 20p</th><th className="text-right font-normal">LN TB 60p</th></tr>
            </thead>
            <tbody>
              {ZONE_ROWS.map(([k, label]) => {
                const s = S.zones[k];
                if (!s) return null;
                return (
                  <tr key={k} className={`border-t border-line/60 ${z.zone === k ? "bg-accent/10" : ""}`}>
                    <td className="py-1.5">{label}</td>
                    <td className="num text-right text-mute">{nf(s.events, 0)}</td>
                    <td className={`num text-right ${s.up20 >= 0.55 ? "text-up" : s.up20 < 0.47 ? "text-down" : ""}`}>{pf(s.up20, 0)}</td>
                    <td className={`num text-right ${tone(s.avg20)}`}>{pf(s.avg20, 1, true)}</td>
                    <td className={`num text-right ${tone(s.avg60)}`}>{pf(s.avg60, 1, true)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-line/60 text-mute">
                <td className="py-1.5">Mua bất kỳ ngày nào (đối chứng)</td><td />
                <td className="num text-right">{pf(S.baseline.up20, 0)}</td>
                <td className="num text-right">{pf(S.baseline.avg20, 1, true)}</td>
                <td className="num text-right">{pf(S.baseline.avg60, 1, true)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-3 text-xs leading-relaxed text-mute">
            Chạy lại đúng luật này trên {nf(S.stocks, 0)} mã (thanh khoản ≥ 5 tỷ/phiên), dữ liệu ~2022–2026, cập nhật {dmy(S.generatedAt)}.
            <b className="text-ink"> Vùng mua đã xác nhận</b> cho kết quả tốt hơn rõ rệt so với mua ngẫu nhiên; vùng gần đáy chưa xác nhận chỉ nhỉnh hơn một chút, nên cần chờ xác nhận.
            <b className="text-ink"> Vùng đỉnh</b> dự báo giảm giá kém: nên hiểu là &quot;đừng mua đuổi&quot; hơn là &quot;chắc chắn sẽ giảm&quot;.
            Năm 2023 vùng mua kém hơn thị trường ở mốc 20 phiên; quá khứ không đảm bảo tương lai.
          </p>
        </div>
      </div>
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

"use client";
// "Vàng · BTC · Dầu": the sell-the-rally news desk (auto news scoring + prices) and the daily research.
import {
  AreaSeries, CandlestickSeries, createChart, LineSeries, LineStyle, type CandlestickData, type ISeriesApi, type UTCTimestamp,
} from "lightweight-charts";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { chartTheme } from "@/components/PriceChart";
import type { Analysis, Asset, BiasDir, Candle, Desk, Frame, PlanState, PriceInfo, PriceResult, Quote, SellPlan } from "@/lib/commodities";

const ASSETS: Asset[] = ["XAU", "BTC", "OIL"];
const LABEL: Record<Asset, { pair: string; name: string }> = {
  XAU: { pair: "XAU/USD", name: "Vàng" }, BTC: { pair: "BTC/USD", name: "Bitcoin" }, OIL: { pair: "WTI", name: "Dầu thô" },
};
const STATE_VI: Record<PlanState, string> = {
  SELL_ZONE: "VÙNG SELL", WAIT_RALLY: "CHỜ HỒI", WATCH: "THEO DÕI", AVOID: "TRÁNH SELL", NEUTRAL: "TRUNG TÍNH", NO_PRICE: "KHÔNG CÓ GIÁ",
};
const STATE_CLS: Record<PlanState, string> = {
  SELL_ZONE: "bg-down text-white border-down",
  WAIT_RALLY: "bg-ref/10 text-ref border-ref/70",
  WATCH: "bg-panel-2 text-ref border-line",
  AVOID: "bg-up/10 text-up border-up/70",
  NEUTRAL: "bg-panel-2 text-mute border-line",
  NO_PRICE: "bg-panel-2 text-mute border-line",
};
const FRAMES: Frame[] = ["D1", "H4", "H1"];
const VN = 7 * 3600;
const REFRESH_MS = 5 * 60_000;
/** live price poll; the server shares one upstream fetch per 15 s between all visitors */
const QUOTE_MS = 20_000;
/** CME futures on Yahoo come ~10 min late; bitcoin trades around the clock with no delay */
const DELAY_NOTE: Record<Asset, string> = { XAU: "giá hợp đồng tương lai, trễ ~10 phút", BTC: "giá trực tiếp", OIL: "giá hợp đồng tương lai, trễ ~10 phút" };
const FRAME_S: Record<Frame, number> = { D1: 86400, H4: 14400, H1: 3600 };

const has = (p: PriceResult | undefined): p is PriceInfo => !!p && !("error" in p);
const fmt = (v: number | null | undefined, a: Asset) => v == null ? "–"
  : a === "BTC" ? v.toLocaleString("en-US", { maximumFractionDigits: 0 })
  : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (v: number, d = 2) => `${v > 0 ? "+" : ""}${v.toFixed(d)}`;
const ago = (ts: number, now: number) => {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  return m < 60 ? `${m} phút` : m < 1440 ? `${Math.round(m / 60)} giờ` : `${Math.round(m / 1440)} ngày`;
};
const dmy = (iso: string) => iso.split("-").reverse().join("/");

function StateBadge({ state, className = "" }: { state: PlanState; className?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide ${STATE_CLS[state]} ${className}`}>{STATE_VI[state]}</span>;
}

export default function CommodityDesk({ initialDesk, initialAnalysis }: { initialDesk: Desk | null; initialAnalysis: Analysis }) {
  const [desk, setDesk] = useState(initialDesk);
  const [an, setAn] = useState(initialAnalysis);
  const [cur, setCur] = useState<Asset>("XAU");
  const [tf, setTf] = useState<Frame>("H4");
  // "x minutes ago" and the analysis age depend on the clock: only render them after hydration
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // asset from the URL hash (shareable), else the last one viewed; timeframe remembered
  useEffect(() => {
    const fromHash = () => {
      const h = location.hash.slice(1).toUpperCase() as Asset;
      if (ASSETS.includes(h)) setCur(h);
    };
    const saved = localStorage.getItem("hh-asset") as Asset | null;
    if (saved && ASSETS.includes(saved)) setCur(saved);
    const f = localStorage.getItem("hh-tf") as Frame | null;
    if (f && FRAMES.includes(f)) setTf(f);
    fromHash();
    addEventListener("hashchange", fromHash);
    return () => removeEventListener("hashchange", fromHash);
  }, []);
  const pick = (a: Asset) => { setCur(a); localStorage.setItem("hh-asset", a); history.replaceState(null, "", `#${a}`); };
  const pickTf = (f: Frame) => { setTf(f); localStorage.setItem("hh-tf", f); };

  // live prices between desk rebuilds; a changed price flashes for a moment
  const [quotes, setQuotes] = useState<Partial<Record<Asset, Quote>>>({});
  const [flash, setFlash] = useState<Partial<Record<Asset, "up" | "down">>>({});
  const prevQ = useRef<Partial<Record<Asset, number>>>({});
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch("/api/hang-hoa/quotes", { cache: "no-store" });
          if (r.ok && !stop) {
            const q = ((await r.json()) as { quotes: Partial<Record<Asset, Quote>> }).quotes;
            const fl: Partial<Record<Asset, "up" | "down">> = {};
            for (const a of ASSETS) {
              const before = prevQ.current[a], v = q[a]?.last;
              if (before != null && v != null && v !== before) fl[a] = v > before ? "up" : "down";
              if (v != null) prevQ.current[a] = v;
            }
            setQuotes(q);
            if (Object.keys(fl).length) { setFlash(fl); setTimeout(() => !stop && setFlash({}), 900); }
          }
        } catch { /* try again next tick */ }
      }
      if (!stop) timer = setTimeout(tick, QUOTE_MS);
    };
    const onVis = () => { if (document.visibilityState === "visible") tick(); };
    tick();
    document.addEventListener("visibilitychange", onVis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  /** desk price info with the live quote applied (only a quote newer than the desk's own price counts) */
  const liveOf = (a: Asset) => {
    const px = desk?.prices[a];
    if (!has(px)) return null;
    const q = quotes[a];
    const last = q && q.t >= (desk?.updated ?? 0) - 30 * 60_000 ? q.last : px.last;
    return { ...px, last, chgPct: ((last - px.prev) / px.prev) * 100, quoteAt: q?.t };
  };
  const flashCls = (a: Asset) => flash[a] === "up" ? "bg-up/25" : flash[a] === "down" ? "bg-down/25" : "";
  // periodic refresh (the server rebuilds the desk every ~15 min)
  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/hang-hoa", { cache: "no-store" });
        if (!r.ok || stop) return;
        const j = (await r.json()) as { desk: Desk | null; analysis: Analysis };
        if (j.desk) setDesk(j.desk);
        setAn(j.analysis);
      } catch { /* keep what we have */ }
    };
    if (!initialDesk) load();
    const t = setInterval(load, REFRESH_MS);
    return () => { stop = true; clearInterval(t); };
  }, [initialDesk]);

  const r = an.assets[cur];
  const g = desk?.assets[cur];
  const p = desk?.prices[cur];
  const lp = liveOf(cur);
  const plan = g?.plan;
  const dist = plan?.zone && lp ? ((plan.zone[0] - lp.last) / lp.last) * 100 : plan?.distToZonePct;
  const okFeeds = desk ? desk.feeds.filter((f) => f.ok && f.n).length : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h1 className="text-xl font-semibold">Vàng · Bitcoin · Dầu <span className="text-down">— canh SELL nhịp hồi</span></h1>
          <p className="mt-1 text-sm text-mute">Tin tức ~30 nguồn quốc tế chấm điểm tự động, kết hợp vị trí giá để tìm vùng bán khi giá hồi lên. Kèm phân tích tổng hợp mỗi sáng.</p>
        </div>
        <p className="text-xs text-mute">
          {desk ? <>Cập nhật {new Date(desk.updated).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })} · {desk.totalItems} tin · {desk.sourceCount} đầu báo · {okFeeds}/{desk.feeds.length} nguồn</> : "Đang tải tin tức…"}
        </p>
      </div>

      {/* asset tabs */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3" role="tablist" aria-label="Chọn tài sản">
        {ASSETS.map((a) => {
          const px = liveOf(a);
          const st = desk?.assets[a]?.plan.state ?? "NO_PRICE";
          const on = a === cur;
          return (
            <button key={a} role="tab" aria-selected={on} onClick={() => pick(a)}
              className={`min-w-0 rounded-xl border p-2 text-left transition-colors sm:p-3 ${on ? "border-accent/60 bg-panel-2" : "border-line bg-panel hover:border-line hover:bg-panel-2/60"}`}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="truncate text-xs text-mute sm:text-sm">{LABEL[a].pair}<span className="ml-1.5 hidden text-[11px] sm:inline">{LABEL[a].name}</span></span>
                {px && <span className={`num text-[11px] sm:text-sm ${px.chgPct >= 0 ? "text-up" : "text-down"}`}>{signed(px.chgPct)}%</span>}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span className={`num truncate rounded px-0.5 text-base font-semibold transition-colors duration-700 sm:text-2xl ${flashCls(a)}`}>{px ? fmt(px.last, a) : "–"}</span>
                <span className="hidden md:block"><StateBadge state={st} /></span>
              </div>
              <div className="mt-1 md:hidden"><span className={`text-[10px] font-bold ${STATE_CLS[st].split(" ").find((c) => c.startsWith("text-"))}`}>{STATE_VI[st]}</span></div>
              {px && <Mini candles={px.candles.D1 ?? []} last={px.last} up={px.chgPct >= 0} asset={a} />}
            </button>
          );
        })}
      </div>

      {/* chart card + calendar */}
      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr] sm:gap-5">
        <section className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-semibold">{r.name}</h2>
              <div className="text-xs text-mute">{has(p) ? p.sym : ""}{lp && <> · <span className={`num rounded px-0.5 font-semibold text-ink transition-colors duration-700 ${flashCls(cur)}`}>{fmt(lp.last, cur)}</span>{" "}
                <span className={lp.chgPct >= 0 ? "text-up" : "text-down"}>{signed(lp.chgPct)}%</span></>}</div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-mute">
                <span className={`h-1.5 w-1.5 rounded-full ${quotes[cur] ? "animate-pulse bg-up" : "bg-mute"}`} aria-hidden />
                {quotes[cur] && now != null ? <>Giá lúc {new Date(quotes[cur]!.t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} · {DELAY_NOTE[cur]}</> : "Đang lấy giá mới…"}
              </div>
            </div>
            <StateBadge state={plan?.state ?? "NO_PRICE"} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1" role="group" aria-label="Khung thời gian">
              {FRAMES.map((f) => (
                <button key={f} onClick={() => pickTf(f)} aria-pressed={tf === f}
                  className={`rounded-md border px-2.5 py-0.5 text-xs ${tf === f ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>{f}</button>
              ))}
            </div>
            <span className="text-[11px] text-mute">— vùng sell · ⋯ SMA20 · giờ VN</span>
          </div>
          {has(p) ? <DeskChart key={cur} price={p} plan={plan} tf={tf} asset={cur} live={quotes[cur]} /> : <p className="py-16 text-center text-sm text-mute">{desk ? "Không lấy được giá." : "Đang tải giá…"}</p>}
          <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-4">
            <Stat k="RSI14" v={has(p) ? p.rsi.toFixed(0) : "–"} />
            <Stat k="Từ đỉnh 20 phiên" v={has(p) ? `${p.fromHigh20Pct.toFixed(1)}%` : "–"} />
            <Stat k="Vùng sell" v={plan?.zone ? `${fmt(plan.zone[0], cur)}–${fmt(plan.zone[1], cur)}` : "–"} />
            <Stat k="Cách vùng" v={dist != null ? `${signed(dist)}%` : "–"} />
          </div>
          <div className="mt-3 flex justify-between text-[11px] text-mute">
            <span>Tin GIẢM {g?.bear ?? 0}</span><span>Bias tin: {((g?.bias ?? 0) * 100).toFixed(0)}</span><span>Tin TĂNG {g?.bull ?? 0}</span>
          </div>
          <div className="relative mt-1 h-2.5 rounded-full bg-gradient-to-r from-down via-[#3a414b] to-up">
            <i className="absolute -top-1 h-[18px] w-1 -translate-x-1/2 rounded-sm bg-white" style={{ left: `${((g?.bias ?? 0) + 1) * 50}%` }} />
          </div>
          <p className="mt-3 text-sm text-ink/85"><b>Tự động:</b> {plan?.text ?? "–"}</p>
          <p className="mt-1.5 text-sm text-ink/85">
            <b>Phân tích:</b> {r.verdict}{" "}
            <span className="whitespace-nowrap tracking-widest text-down" title={`Độ tin cậy sell ${r.conviction}/5`}>{"●".repeat(r.conviction)}{"○".repeat(5 - r.conviction)}</span>
          </p>
        </section>

        <section className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Lịch sự kiện cần canh cho {cur}</h3>
          </div>
          <Calendar asset={cur} items={an.calendar.filter((c) => c.impact.includes(cur) || c.impact.startsWith("Cả 3"))} />
          <Link href={`/hang-hoa/lich-su-kien?ma=${cur}`}
            className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-medium text-accent hover:bg-accent/20">
            Xem toàn bộ lịch & đánh giá nhận định
            <span className="rounded-full bg-ref/15 px-1.5 py-px text-[10px] font-bold text-ref">PREMIUM</span>
            <span aria-hidden>→</span>
          </Link>
        </section>
      </div>

      {/* research + live news */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr] sm:gap-5">
        <Research a={r} asOf={an.asOf} plan={plan} asset={cur} now={now} />
        {g ? <LiveNews key={cur} g={g} now={now} /> : (
          <section className="rounded-xl border border-line bg-panel p-4"><h3 className="text-sm font-semibold">Tin tức trực tiếp</h3><p className="mt-2 text-sm text-mute">{desk ? "Chưa có dữ liệu." : "Đang tải…"}</p></section>
        )}
      </div>

      {/* macro */}
      <section className="rounded-xl border border-line bg-panel p-3 sm:p-4">
        <h2 className="mb-2 font-semibold">{an.macro.title}</h2>
        <div className="mb-3 rounded-md border-l-[3px] border-down bg-down/10 px-3 py-2 text-sm"><b>Logic sell:</b> {an.macro.sellLogic}</div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink/85">{an.macro.points.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <div className="mt-3 rounded-md border-l-[3px] border-ref bg-ref/10 px-3 py-2 text-sm"><b>Rủi ro cho lệnh sell:</b> {an.macro.risk}</div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2 sm:gap-5">
        <section className="rounded-xl border border-line bg-panel p-3 sm:p-4">
          <h3 className="mb-2 text-sm font-semibold">Cách đọc tín hiệu</h3>
          <dl className="space-y-2 text-sm">
            {([
              ["SELL_ZONE", "Tin tức nghiêng giảm và giá đã hồi lên vùng SMA20 + 0,5–1,5 ATR hoặc RSI ≥ 62. Canh nến từ chối để sell."],
              ["WAIT_RALLY", "Tin nghiêng giảm nhưng giá đang thấp. Không đuổi sell, đặt cảnh báo ở vùng sell."],
              ["WATCH", "Giá đã hồi nhưng tin trung tính. Cần thêm tin xấu mới vào lệnh."],
              ["AVOID", "Tin nghiêng tăng mạnh. Sell lúc này là đi ngược dòng tin."],
              ["NEUTRAL", "Không có lợi thế rõ."],
            ] as [PlanState, string][]).map(([s, t]) => (
              <div key={s} className="flex gap-3"><dt className="w-24 shrink-0"><StateBadge state={s} /></dt><dd className="text-ink/85">{t}</dd></div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-mute">Điểm tin: −3 (rất tiêu cực cho giá) → +3 (rất tích cực). Chấm bằng bộ từ khóa (Fed, USD, lợi suất, ETF, tồn kho, OPEC, Hormuz…), có trọng số theo độ uy tín nguồn và độ mới (bán rã ~36 giờ). Đây là chấm điểm tự động theo tiêu đề, cần đọc lại tin quan trọng.</p>
        </section>
        <section className="rounded-xl border border-line bg-panel p-3 sm:p-4">
          <h3 className="mb-2 text-sm font-semibold">Nguồn phân tích tổng hợp (nghiên cứu ngày {dmy(an.asOf)})</h3>
          <ol className="list-decimal space-y-0.5 pl-5 text-[13px] sm:columns-2">
            {an.sources.map((s, i) => <li key={i} className="break-inside-avoid"><a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{s.name}</a></li>)}
          </ol>
          {desk && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-semibold">Tình trạng nguồn tin tự động</h3>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {desk.feeds.map((f) => (
                  <span key={f.name} title={f.err ?? ""} className={`rounded bg-panel-2 px-1.5 py-0.5 ${f.ok && f.n ? "text-mute" : "text-down"}`}>{f.name} {f.ok ? `(${f.n})` : "✕"}</span>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
      <p className="text-center text-xs text-mute">Công cụ tổng hợp tin để tham khảo, không phải khuyến nghị đầu tư. Luôn tự kiểm tra giá thực tế và quản lý rủi ro.</p>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div className="rounded-md bg-panel-2 px-2 py-1.5 text-mute">{k}<b className="num block text-[13px] text-ink">{v}</b></div>;
}

const BIAS: Record<BiasDir, { label: string; cls: string }> = {
  up: { label: "▲ Nghiêng tăng", cls: "border-up/50 bg-up/10 text-up" },
  down: { label: "▼ Nghiêng giảm", cls: "border-down/50 bg-down/10 text-down" },
  mixed: { label: "↕ Hai chiều", cls: "border-ref/50 bg-ref/10 text-ref" },
};

function Calendar({ items, asset }: { items: Analysis["calendar"]; asset: Asset }) {
  if (!items.length) return <p className="text-sm text-mute">Không có sự kiện đáng chú ý.</p>;
  return (
    <ul className="divide-y divide-line/60 text-sm">
      {items.map((c, i) => {
        const b = c.bias?.[asset];
        return (
          <li key={i} className="py-2">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-medium text-accent">{c.date}</div>
              {b && <span className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${BIAS[b.dir].cls}`}>{asset} {BIAS[b.dir].label}</span>}
            </div>
            <div className="mt-0.5">{c.event}</div>
            <div className="text-xs text-mute">Ảnh hưởng: {c.impact}</div>
            {b && <p className="mt-1 text-xs leading-relaxed text-ink/80">{b.note}</p>}
          </li>
        );
      })}
    </ul>
  );
}

function Research({ a, asOf, plan, asset, now }: { a: Analysis["assets"][Asset]; asOf: string; plan?: SellPlan; asset: Asset; now: number | null }) {
  const today = now == null ? asOf : new Date(now + VN * 1000).toISOString().slice(0, 10);
  const age = Math.round((Date.parse(today) - Date.parse(asOf)) / 864e5);
  return (
    <section className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
      <h3 className="text-sm font-semibold">{a.name} — phân tích tổng hợp đa nguồn</h3>
      <div className="my-2 flex flex-wrap gap-1.5 text-[11px]">
        <span className={`rounded-full px-2 py-0.5 ${age > 1 ? "bg-down/10 text-down" : "bg-up/10 text-up"}`}>
          {age <= 0 ? `Mới · ${dmy(asOf)}` : `Phân tích ngày ${dmy(asOf)} · cũ ${age} ngày`}
        </span>
        <span className="rounded-full bg-panel-2 px-2 py-0.5 text-mute">Cập nhật mỗi sáng</span>
      </div>
      <p className="text-sm leading-relaxed text-ink/85">{a.summary}</p>
      <div className="my-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg bg-down/10 p-2.5">
          <h4 className="mb-1 text-[13px] font-semibold text-down">▼ Lực đẩy GIẢM (thuận sell)</h4>
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ink/85">{a.bear.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
        <div className="rounded-lg bg-up/10 p-2.5">
          <h4 className="mb-1 text-[13px] font-semibold text-up">▲ Rủi ro TĂNG (ngược sell)</h4>
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ink/85">{a.bull.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <div className="rounded-lg bg-panel-2 p-2.5"><b className="mb-1 block text-xs font-normal text-mute">Vùng canh SELL</b>{a.levels.sellZones.map((x, i) => <div key={i}>{x}</div>)}</div>
        <div className="rounded-lg bg-panel-2 p-2.5"><b className="mb-1 block text-xs font-normal text-mute">Hỗ trợ / mục tiêu</b>{a.levels.supports.map((x, i) => <div key={i}>{x}</div>)}</div>
      </div>
      {a.levels.note && <p className="mt-1.5 text-xs text-mute">{a.levels.note}</p>}
      <div className="mt-3 rounded-lg border border-dashed border-down/70 bg-panel-2 px-3 py-2 text-[13px]"><b>Kịch bản:</b> {a.plan}</div>
      {plan?.zone && (
        <div className="mt-2 rounded-lg border border-dashed border-accent/70 bg-panel-2 px-3 py-2 text-[13px]">
          <b>Vùng tự động theo giá (SMA20 ± ATR):</b> sell {fmt(plan.zone[0], asset)} – {fmt(plan.zone[1], asset)} · vô hiệu trên {fmt(plan.invalidation, asset)} · mục tiêu {fmt(plan.target, asset)}
        </div>
      )}
    </section>
  );
}

const NEWS_FILTERS = [["all", "Tất cả"], ["bear", "Tin giảm"], ["bull", "Tin tăng"], ["t1", "Nguồn lớn"]] as const;
const NEWS_PAGE = 40;

function LiveNews({ g, now }: { g: Desk["assets"][Asset]; now: number | null }) {
  const [f, setF] = useState<(typeof NEWS_FILTERS)[number][0]>("all");
  const [q, setQ] = useState("");
  const [more, setMore] = useState(false);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return g.news.filter((n) =>
      (f === "all" || (f === "bear" && n.score < 0) || (f === "bull" && n.score > 0) || (f === "t1" && n.tier1)) &&
      (!s || `${n.title} ${n.source}`.toLowerCase().includes(s)));
  }, [g, f, q]);
  const shown = more ? list : list.slice(0, NEWS_PAGE);
  return (
    <section className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
      <h3 className="text-sm font-semibold">Tin tức trực tiếp · {g.count} tin từ {g.sourceCount} đầu báo</h3>
      <div className="mt-2 text-xs text-mute">Chủ đề đẩy giá xuống (tần suất):</div>
      <Chips items={g.bearDrivers} cls="bg-down/10 text-down" />
      <div className="text-xs text-mute">Chủ đề đẩy giá lên:</div>
      <Chips items={g.bullDrivers} cls="bg-up/10 text-up" />
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {NEWS_FILTERS.map(([k, l]) => (
            <button key={k} onClick={() => setF(k)} aria-pressed={f === k}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1 text-xs ${f === k ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc theo từ khóa / nguồn…" aria-label="Lọc tin"
          className="min-w-[140px] flex-1 rounded-lg border border-line bg-panel-2 px-2.5 py-1 text-sm outline-none focus:border-accent/60" />
      </div>
      <ul className="max-h-[720px] divide-y divide-line/60 overflow-y-auto border-t border-line">
        {shown.map((n, i) => {
          const c = n.score < 0 ? "bg-down/10 text-down" : n.score > 0 ? "bg-up/10 text-up" : "bg-panel-2 text-mute";
          return (
            <li key={`${n.link}-${i}`} className="grid grid-cols-[40px_1fr] gap-2.5 py-2">
              <span className={`num h-fit rounded-md py-1 text-center text-xs font-bold ${c}`}>{n.score > 0 ? "+" : ""}{n.score}</span>
              <div className="min-w-0">
                <a href={n.link} target="_blank" rel="noopener noreferrer" className="text-[13.5px] leading-snug hover:text-accent">{n.title}</a>
                <div className="mt-0.5 text-[11.5px] text-mute">
                  <span className={n.tier1 ? "text-ref" : ""}>{n.source}</span>{now != null && <> · {ago(n.ts, now)} trước</>}{n.macroOnly ? " · vĩ mô" : ""}
                </div>
              </div>
            </li>
          );
        })}
        {!list.length && <li className="py-3 text-sm text-mute">Không có tin phù hợp.</li>}
      </ul>
      {list.length > shown.length && (
        <button onClick={() => setMore(true)} className="mt-2 w-full rounded-lg border border-line py-1.5 text-xs text-mute hover:text-ink">Xem thêm {list.length - shown.length} tin</button>
      )}
    </section>
  );
}

function Chips({ items, cls }: { items: { k: string; n: number }[]; cls: string }) {
  return (
    <div className="mb-2.5 mt-1 flex flex-wrap gap-1.5">
      {items.length ? items.map((d) => <span key={d.k} className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{d.k} ×{d.n}</span>) : <span className="text-xs text-mute">–</span>}
    </div>
  );
}

// ---------------- charts ----------------
const priceFormat = (a: Asset) => ({ type: "price" as const, precision: a === "BTC" ? 0 : 2, minMove: a === "BTC" ? 1 : 0.01 });

/** ~6 months of daily closes as a small area chart inside an asset tab. */
function Mini({ candles, last, up, asset }: { candles: Candle[]; last: number; up: boolean; asset: Asset }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !candles.length) return;
    const byDay = new Map<string, number>();
    for (const b of candles.slice(-130)) byDay.set(new Date((b[0] + VN) * 1000).toISOString().slice(0, 10), b[4]);
    const data = [...byDay].map(([time, value]) => ({ time, value }));
    data[data.length - 1].value = last;
    const col = up ? "#22c55e" : "#ef4444";
    const chart = createChart(el, {
      autoSize: true, handleScroll: false, handleScale: false,
      layout: { background: { color: "transparent" }, textColor: "#7d8896", fontSize: 10, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { visible: false }, timeScale: { visible: false },
      crosshair: { vertLine: { visible: false, labelVisible: false }, horzLine: { visible: false, labelVisible: false } },
    });
    chart.addSeries(AreaSeries, {
      lineColor: col, lineWidth: 2, topColor: col + "44", bottomColor: col + "00",
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: priceFormat(asset),
    }).setData(data);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, last, up, asset]);
  return <div ref={ref} className="pointer-events-none mt-1.5 h-10 sm:h-16" aria-hidden />;
}

/** Candles with SMA20 and the auto plan's sell zone / SL / TP lines. Times are shown in Vietnam time. */
function DeskChart({ price, plan, tf, asset, live }: { price: PriceInfo; plan?: SellPlan; tf: Frame; asset: Asset; live?: Quote }) {
  const ref = useRef<HTMLDivElement>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const lastBar = useRef<CandlestickData<UTCTimestamp> | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const raw = price.candles[tf] ?? price.candles.D1 ?? [];
    const seen = new Map<number, { time: UTCTimestamp; open: number; high: number; low: number; close: number }>();
    for (const [t, o, h, l, c] of raw) seen.set(t + VN, { time: (t + VN) as UTCTimestamp, open: o, high: h, low: l, close: c });
    const data = [...seen.values()].sort((a, b) => a.time - b.time);
    if (!data.length) return;
    const chart = createChart(el, {
      ...chartTheme,
      layout: { ...chartTheme.layout, background: { color: "transparent" }, attributionLogo: false },
      autoSize: true,
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderVisible: false, timeVisible: tf !== "D1", secondsVisible: false, rightOffset: 4 },
      // phones: horizontal drag pans the chart, vertical swipes scroll the page
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    });
    const s = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e", downColor: "#ef4444", borderVisible: false, wickUpColor: "#22c55e", wickDownColor: "#ef4444",
      priceFormat: priceFormat(asset),
    });
    s.setData(data);
    seriesRef.current = s;
    lastBar.current = { ...data[data.length - 1] };
    const sma = [];
    for (let i = 19; i < data.length; i++) sma.push({ time: data[i].time, value: data.slice(i - 19, i + 1).reduce((a, b) => a + b.close, 0) / 20 });
    chart.addSeries(LineSeries, {
      color: "rgba(201,211,221,.55)", lineWidth: 1, lineStyle: LineStyle.Dotted,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    }).setData(sma);
    if (plan?.zone) {
      const line = (p: number | undefined, title: string, color: string, style = LineStyle.Dashed) =>
        p != null && s.createPriceLine({ price: p, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true, title });
      line(plan.zone[1], "Sell ↑", "rgba(239,68,68,.85)");
      line(plan.zone[0], "Sell ↓", "rgba(239,68,68,.85)");
      line(plan.invalidation, "SL", "rgba(239,68,68,.4)", LineStyle.Dotted);
      line(plan.target, "TP", "rgba(34,197,94,.6)", LineStyle.Dotted);
    }
    const n = { D1: 120, H4: 150, H1: 160 }[tf];
    chart.timeScale().setVisibleLogicalRange({ from: data.length - n, to: data.length + 3 });
    return () => { chart.remove(); seriesRef.current = null; lastBar.current = null; };
  }, [price, plan, tf, asset]);

  // live price: move the last candle, or open a new intraday one when its period has started
  useEffect(() => {
    const s = seriesRef.current, b = lastBar.current;
    if (!s || !b || !live) return;
    const t = Math.floor(live.t / 1000);
    if (t + VN < b.time) return; // older than the candles we have
    const start = (Math.floor(t / FRAME_S[tf]) * FRAME_S[tf] + VN) as UTCTimestamp;
    const next = tf !== "D1" && start > b.time
      ? { time: start, open: b.close, high: Math.max(b.close, live.last), low: Math.min(b.close, live.last), close: live.last }
      : { ...b, high: Math.max(b.high, live.last), low: Math.min(b.low, live.last), close: live.last };
    s.update(next);
    lastBar.current = next;
  }, [live, tf]);
  return <div ref={ref} className="mt-2 h-[280px] sm:h-[340px]" />;
}

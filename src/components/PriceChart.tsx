"use client";
import {
  CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries, LineStyle,
  type IChartApi, type ISeriesApi, type SeriesType, type UTCTimestamp,
} from "lightweight-charts";
import { useCallback, useEffect, useRef, useState } from "react";
import { bollinger, rsi, sma } from "@/lib/indicators";
import { marketOpenNow, TIMEFRAMES, type Timeframe } from "@/lib/market";
import { nyOffsetSec, usMarketOpenNow } from "@/lib/us/clock";
import type { Bar } from "@/lib/types";

const RANGES = [
  { k: "3M", days: 66 }, { k: "6M", days: 130 }, { k: "1Y", days: 250 }, { k: "3Y", days: 750 }, { k: "Tất cả", days: 0 },
];
/** Bars shown when an intraday timeframe is first opened. */
const INTRADAY_VIEW: Record<Exclude<Timeframe, "D">, number> = { "1m": 240, "15m": 96, "1h": 100 };
const POLL_MS = 15_000;
const VN_OFFSET_S = 7 * 3600;

export const chartTheme = {
  layout: { background: { type: ColorType.Solid, color: "#121826" }, textColor: "#8a96ad", fontSize: 11,
    panes: { separatorColor: "#243049" } },
  grid: { vertLines: { color: "#1a2234" }, horzLines: { color: "#1a2234" } },
  rightPriceScale: { borderColor: "#243049" },
  timeScale: { borderColor: "#243049" },
  crosshair: { mode: 0 },
};

type Series = { candles: ISeriesApi<"Candlestick">; lines: ISeriesApi<SeriesType>[]; vol: ISeriesApi<"Histogram">; rsi: ISeriesApi<"Line"> };

/** market "us": bars from /api/us/bars, New York session hours and New York time on intraday charts. */
export default function PriceChart({ symbol, bars: initial, height = 520, market = "vn" }: { symbol: string; bars: Bar[]; height?: number; market?: "vn" | "us" }) {
  const us = market === "us";
  const isOpen = us ? usMarketOpenNow : marketOpenNow;
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<Series | null>(null);
  const fitted = useRef("");
  const lastSig = useRef(""); // last candle seen, to flash the price when it changes
  const [tf, setTf] = useState<Timeframe>("D");
  const [bars, setBars] = useState<Bar[]>(initial);
  const [barsTf, setBarsTf] = useState<Timeframe>("D"); // timeframe the bars belong to
  const [range, setRange] = useState("6M");
  const [showBB, setShowBB] = useState(false);
  const [live, setLive] = useState<boolean | null>(null); // null until the first check
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const intraday = tf !== "D";

  // ---- data: load on timeframe change, then poll while the market is open ----
  const load = useCallback(async (which: Timeframe, signal?: AbortSignal) => {
    const r = await fetch(`${us ? "/api/us/bars/" : "/api/bars/"}${encodeURIComponent(symbol)}?tf=${which}`, { signal, cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as { bars: Bar[]; live: boolean; fetchedAt: number };
  }, [symbol, us]);

  useEffect(() => {
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const tick = async () => {
      if (first) setLoading(true);
      try {
        const j = await load(tf, ac.signal);
        if (j.bars.length) {
          const b = j.bars.at(-1)!;
          const sig = `${tf}|${b.time}|${b.close}`;
          if (!first && lastSig.current && sig !== lastSig.current) { setFlash(true); setTimeout(() => setFlash(false), 700); }
          lastSig.current = sig;
          setBars(j.bars);
          setBarsTf(tf);
        }
        setLive(j.live);
        setUpdatedAt(j.fetchedAt);
      } catch { /* keep the last data; try again next tick */ }
      if (first) setLoading(false);
      first = false;
      if (!ac.signal.aborted && isOpen() && document.visibilityState === "visible") timer = setTimeout(tick, POLL_MS);
      else if (!ac.signal.aborted && isOpen()) timer = setTimeout(tick, POLL_MS * 4); // hidden tab: slow down
      else setLive(false);
    };
    // Daily data came with the page; during the session fetch it again right away so the last candle is current.
    if (tf === "D" && !isOpen()) { setBars(initial); setBarsTf("D"); setLive(false); }
    else tick();
    return () => { ac.abort(); if (timer) clearTimeout(timer); };
  }, [tf, load, initial]);

  // ---- chart: rebuilt when the timeframe or overlays change ----
  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      ...chartTheme, autoSize: true, height,
      // a vertical swipe on a phone scrolls the page; horizontal swipe still pans, pinch still zooms
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      timeScale: { ...chartTheme.timeScale, timeVisible: intraday, secondsVisible: false },
    });
    chartRef.current = chart;
    const lineOpts = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e", downColor: "#ef4444", borderVisible: false, wickUpColor: "#22c55e", wickDownColor: "#ef4444",
    });
    const lines: ISeriesApi<SeriesType>[] = [
      chart.addSeries(LineSeries, { ...lineOpts, color: "#60a5fa", lineWidth: 1 }),
      chart.addSeries(LineSeries, { ...lineOpts, color: "#f59e0b", lineWidth: 1 }),
      chart.addSeries(LineSeries, { ...lineOpts, color: "#c084fc", lineWidth: 2 }),
    ];
    if (showBB) {
      lines.push(chart.addSeries(LineSeries, { ...lineOpts, color: "#64748b", lineWidth: 1, lineStyle: LineStyle.Dashed }));
      lines.push(chart.addSeries(LineSeries, { ...lineOpts, color: "#64748b", lineWidth: 1, lineStyle: LineStyle.Dashed }));
    }
    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    const rs = chart.addSeries(LineSeries, { ...lineOpts, color: "#e879f9", lineWidth: 1 }, 1);
    rs.createPriceLine({ price: 70, color: "#ef444480", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    rs.createPriceLine({ price: 30, color: "#22c55e80", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    const panes = chart.panes();
    panes[0]?.setStretchFactor(4);
    panes[1]?.setStretchFactor(1);
    seriesRef.current = { candles, lines, vol, rsi: rs };
    fitted.current = ""; // a new chart needs its visible range set again
    return () => { chart.remove(); chartRef.current = null; seriesRef.current = null; };
  }, [height, showBB, intraday, tf]);

  // ---- push data into the series; keeps the user's zoom when only new prices arrive ----
  useEffect(() => {
    const s = seriesRef.current, chart = chartRef.current;
    if (!s || !chart || !bars.length || barsTf !== tf) return; // wait for this timeframe's data
    // Intraday times are shown in local market time (Vietnam / New York): the chart library formats timestamps as UTC.
    const offs = new Map<number, number>();
    const nyOff = (time: number) => { const d = Math.floor(time / 86400); let o = offs.get(d); if (o === undefined) offs.set(d, (o = nyOffsetSec(time))); return o; };
    const t = (b: Bar) => (intraday ? b.time + (us ? nyOff(b.time) : VN_OFFSET_S) : b.time) as UTCTimestamp;
    const close = bars.map((b) => b.close);
    const lineData = (vals: number[]) => bars.flatMap((b, i) => (Number.isFinite(vals[i]) ? [{ time: t(b), value: vals[i] }] : []));
    s.candles.setData(bars.map((b) => ({ time: t(b), open: b.open, high: b.high, low: b.low, close: b.close })));
    const overlays = [sma(close, 20), sma(close, 50), sma(close, 200)];
    if (s.lines.length > 3) { const bb = bollinger(close, 20, 2); overlays.push(bb.upper, bb.lower); }
    s.lines.forEach((l, i) => l.setData(lineData(overlays[i])));
    s.vol.setData(bars.map((b, i) => ({
      time: t(b), value: b.volume,
      color: i > 0 && b.close < bars[i - 1].close ? "rgba(239,68,68,0.45)" : "rgba(34,197,94,0.45)",
    })));
    s.rsi.setData(lineData(rsi(close, 14)));

    // Set the visible range only for a new chart or a new range choice, not on each live update.
    const key = `${tf}|${range}`;
    if (fitted.current === key) return;
    fitted.current = key;
    const n = intraday ? INTRADAY_VIEW[tf as Exclude<Timeframe, "D">] : RANGES.find((r) => r.k === range)?.days ?? 0;
    if (!n) chart.timeScale().fitContent();
    else chart.timeScale().setVisibleLogicalRange({ from: bars.length - n, to: bars.length + 2 });
  }, [bars, barsTf, tf, range, showBB, intraday, us]);

  const last = bars.at(-1);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex overflow-hidden rounded-md border border-line" role="group" aria-label="Khung thời gian">
          {(Object.keys(TIMEFRAMES) as Timeframe[]).map((k) => (
            <button key={k} onClick={() => setTf(k)} aria-pressed={tf === k}
              className={`px-2.5 py-1 ${tf === k ? "bg-accent/20 text-accent" : "text-mute hover:text-ink"}`}>{TIMEFRAMES[k].label}</button>
          ))}
        </div>
        {!intraday && (
          <div className="flex overflow-hidden rounded-md border border-line">
            {RANGES.map((r) => (
              <button key={r.k} onClick={() => setRange(r.k)}
                className={`px-2.5 py-1 ${range === r.k ? "bg-accent/20 text-accent" : "text-mute hover:text-ink"}`}>{r.k}</button>
            ))}
          </div>
        )}
        <label className="flex cursor-pointer items-center gap-1.5 text-mute">
          <input type="checkbox" checked={showBB} onChange={(e) => setShowBB(e.target.checked)} className="accent-accent" /> Bollinger
        </label>
        <div className="ml-auto flex items-center gap-2 text-mute">
          {loading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent/30 border-t-accent" aria-label="Đang tải" />}
          {live ? (
            <span className="flex items-center gap-1.5 rounded border border-down/40 px-1.5 py-0.5 text-[10px] font-semibold text-down" title={`Tự cập nhật mỗi ${POLL_MS / 1000} giây trong phiên`}>
              <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-down opacity-75" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-down" /></span>
              LIVE
            </span>
          ) : live === false ? <span className="text-[11px]">Ngoài giờ giao dịch</span> : null}
          {last && <span className={`num rounded px-1 font-semibold text-ink transition-colors ${flash ? "bg-accent/25" : ""}`}>{last.close.toLocaleString(us ? "en-US" : "vi-VN")}</span>}
          {updatedAt && <span className="text-[11px]">· {new Date(updatedAt).toLocaleTimeString("vi-VN")}</span>}
        </div>
      </div>
      <div className="mb-2 flex gap-3 text-[11px] text-mute">
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#60a5fa] align-middle" />MA20</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#f59e0b] align-middle" />MA50</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#c084fc] align-middle" />MA200</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#e879f9] align-middle" />RSI(14)</span>
        {intraday && <span className="ml-auto">{us ? "Giờ New York" : "Giờ Việt Nam"} · mỗi nến {TIMEFRAMES[tf].label}</span>}
      </div>
      <div ref={ref} style={{ height }} />
    </div>
  );
}

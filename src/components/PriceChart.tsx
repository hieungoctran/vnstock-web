"use client";
import {
  CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries, LineStyle,
  type IChartApi, type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { bollinger, rsi, sma } from "@/lib/indicators";
import type { Bar } from "@/lib/types";

const RANGES = [
  { k: "3M", days: 66 }, { k: "6M", days: 130 }, { k: "1Y", days: 250 }, { k: "3Y", days: 750 }, { k: "Tất cả", days: 0 },
];

export const chartTheme = {
  layout: { background: { type: ColorType.Solid, color: "#121826" }, textColor: "#8a96ad", fontSize: 11,
    panes: { separatorColor: "#243049" } },
  grid: { vertLines: { color: "#1a2234" }, horzLines: { color: "#1a2234" } },
  rightPriceScale: { borderColor: "#243049" },
  timeScale: { borderColor: "#243049" },
  crosshair: { mode: 0 },
};

export default function PriceChart({ bars, height = 520 }: { bars: Bar[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setRange] = useState("6M");
  const [showBB, setShowBB] = useState(false);

  useEffect(() => {
    if (!ref.current || !bars.length) return;
    const chart = createChart(ref.current, { ...chartTheme, autoSize: true, height });
    chartRef.current = chart;
    const t = (b: Bar) => b.time as UTCTimestamp;
    const close = bars.map((b) => b.close);

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e", downColor: "#ef4444", borderVisible: false, wickUpColor: "#22c55e", wickDownColor: "#ef4444",
    });
    candles.setData(bars.map((b) => ({ time: t(b), open: b.open, high: b.high, low: b.low, close: b.close })));

    const line = (vals: number[], color: string, width: 1 | 2 = 1, style = LineStyle.Solid, pane = 0) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      s.setData(bars.flatMap((b, i) => (Number.isFinite(vals[i]) ? [{ time: t(b), value: vals[i] }] : [])));
      return s;
    };
    line(sma(close, 20), "#60a5fa");
    line(sma(close, 50), "#f59e0b");
    line(sma(close, 200), "#c084fc", 2);
    if (showBB) {
      const bb = bollinger(close, 20, 2);
      line(bb.upper, "#64748b", 1, LineStyle.Dashed);
      line(bb.lower, "#64748b", 1, LineStyle.Dashed);
    }

    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    vol.setData(bars.map((b, i) => ({
      time: t(b), value: b.volume,
      color: i > 0 && b.close < bars[i - 1].close ? "rgba(239,68,68,0.45)" : "rgba(34,197,94,0.45)",
    })));

    const r = rsi(close, 14);
    const rs = line(r, "#e879f9", 1, LineStyle.Solid, 1);
    rs.createPriceLine({ price: 70, color: "#ef444480", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    rs.createPriceLine({ price: 30, color: "#22c55e80", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    const panes = chart.panes();
    panes[0]?.setStretchFactor(4);
    panes[1]?.setStretchFactor(1);

    return () => { chart.remove(); chartRef.current = null; };
  }, [bars, height, showBB]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !bars.length) return;
    const days = RANGES.find((r) => r.k === range)?.days ?? 0;
    if (!days) chart.timeScale().fitContent();
    else chart.timeScale().setVisibleLogicalRange({ from: bars.length - days, to: bars.length + 2 });
  }, [range, bars, showBB]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex overflow-hidden rounded-md border border-line">
          {RANGES.map((r) => (
            <button key={r.k} onClick={() => setRange(r.k)}
              className={`px-2.5 py-1 ${range === r.k ? "bg-accent/20 text-accent" : "text-mute hover:text-ink"}`}>{r.k}</button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-mute">
          <input type="checkbox" checked={showBB} onChange={(e) => setShowBB(e.target.checked)} className="accent-accent" /> Bollinger
        </label>
        <div className="ml-auto flex gap-3 text-mute">
          <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#60a5fa] align-middle" />MA20</span>
          <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#f59e0b] align-middle" />MA50</span>
          <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#c084fc] align-middle" />MA200</span>
          <span><i className="mr-1 inline-block h-0.5 w-3 bg-[#e879f9] align-middle" />RSI(14)</span>
        </div>
      </div>
      <div ref={ref} style={{ height }} />
    </div>
  );
}

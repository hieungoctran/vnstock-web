"use client";
import { createChart, HistogramSeries, LineSeries, AreaSeries, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { chartTheme } from "./PriceChart";

export type Point = { time: number | string; value: number };

function toTime(t: number | string): UTCTimestamp {
  return (typeof t === "number" ? t : Math.floor(Date.parse(t + "T00:00:00Z") / 1000)) as UTCTimestamp;
}

/** Small single-series chart: histogram (green/red by sign), line or area. */
export default function SeriesChart({
  data, kind = "histogram", height = 200, color = "#60a5fa", bands,
}: { data: Point[]; kind?: "histogram" | "line" | "area"; height?: number; color?: string; bands?: number[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || !data.length) return;
    const el = ref.current;
    const chart = createChart(el, {
      ...chartTheme, layout: { ...chartTheme.layout, attributionLogo: false },
      autoSize: true, height, handleScroll: false, handleScale: false,
    });
    const pts = data.map((d) => ({ time: toTime(d.time), value: d.value }));
    if (kind === "histogram") {
      const s = chart.addSeries(HistogramSeries, { priceLineVisible: false });
      s.setData(pts.map((p) => ({ ...p, color: p.value >= 0 ? "rgba(34,197,94,0.75)" : "rgba(239,68,68,0.75)" })));
    } else {
      const s = kind === "area"
        ? chart.addSeries(AreaSeries, { lineColor: color, topColor: color + "55", bottomColor: color + "05", lineWidth: 2, priceLineVisible: false })
        : chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false });
      s.setData(pts);
      for (const b of bands ?? []) s.createPriceLine({ price: b, color: "#8a96ad80", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" });
    }
    chart.timeScale().fitContent();
    // Charts inside hidden tabs start at width 0: refit once they become visible.
    let lastW = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== lastW) { lastW = el.clientWidth; requestAnimationFrame(() => chart.timeScale().fitContent()); }
    });
    ro.observe(el);
    return () => { ro.disconnect(); chart.remove(); };
  }, [data, kind, height, color, bands]);
  return <div ref={ref} style={{ height }} />;
}

import type { Signal } from "@/lib/types";

/** `short`: on phones show only the Vietnamese word (for narrow cards). */
export function SignalBadge({ signal, size = "md", short = false }: { signal: Signal | string; size?: "sm" | "md" | "lg"; short?: boolean }) {
  const map: Record<string, string> = {
    BUY: "bg-up/15 text-up border-up/40",
    SELL: "bg-down/15 text-down border-down/40",
    HOLD: "bg-ref/10 text-ref border-ref/40",
  };
  const label: Record<string, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Theo dõi" };
  const pad = size === "lg" ? "px-3 py-1 text-base" : size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border font-semibold ${pad} ${map[signal] ?? ""}`}>
      <span className={short ? "hidden sm:inline" : ""}>{signal}</span>
      <span className={short ? "sm:font-normal sm:opacity-80" : "font-normal opacity-80"}><span className={short ? "hidden sm:inline" : ""}>· </span>{label[signal] ?? ""}</span>
    </span>
  );
}

export function ScoreBar({ score }: { score: number }) {
  const pos = (score + 100) / 2; // 0..100
  return (
    <div className="relative h-2 w-full rounded-full bg-gradient-to-r from-down/60 via-ref/40 to-up/60">
      <div className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded bg-ink shadow" style={{ left: `${pos}%` }} />
      <div className="absolute top-0 h-2 w-px bg-bg/60" style={{ left: "30%" }} />
      <div className="absolute top-0 h-2 w-px bg-bg/60" style={{ left: "70%" }} />
    </div>
  );
}

export function Panel({ title, children, className = "", right }: { title?: string; children: React.ReactNode; className?: string; right?: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-line bg-panel ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          {right}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "up" | "down" }) {
  return (
    <div>
      <div className="text-xs text-mute">{label}</div>
      <div className={`num mt-0.5 font-semibold ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</div>
    </div>
  );
}

export const tone = (x: number) => (x > 0 ? "text-up" : x < 0 ? "text-down" : "text-ref");

const ZONE_STYLE: Record<string, { label: string; cls: string; dot: string }> = {
  BUY_ZONE: { label: "Vùng mua", cls: "border-up/50 bg-up/15 text-up", dot: "bg-up" },
  NEAR_BOTTOM: { label: "Gần đáy", cls: "border-up/30 bg-up/5 text-up/90", dot: "bg-up/60" },
  RISKY_BOTTOM: { label: "Giảm sâu", cls: "border-ref/40 bg-ref/10 text-ref", dot: "bg-ref" },
  SELL_ZONE: { label: "Vùng bán", cls: "border-down/50 bg-down/15 text-down", dot: "bg-down" },
  NEAR_TOP: { label: "Gần đỉnh", cls: "border-down/30 bg-down/5 text-down/90", dot: "bg-down/60" },
  NEUTRAL: { label: "Trung tính", cls: "border-line bg-panel-2 text-mute", dot: "bg-mute" },
};

/** Price zone (bottom / top / neutral) badge. */
export function ZoneBadge({ zone, size = "md" }: { zone: string | null | undefined; size?: "sm" | "md" | "lg" }) {
  if (!zone) return <span className="text-mute">—</span>;
  const s = ZONE_STYLE[zone] ?? ZONE_STYLE.NEUTRAL;
  const sz = size === "lg" ? "px-3 py-1 text-sm" : size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border font-semibold ${s.cls} ${sz}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />{s.label}
    </span>
  );
}

export type GaugeSegment = { from: number; to: number; color: string };

/** Signal scores: SELL ≤ −40 < HOLD < +40 ≤ BUY. */
export const SCORE_SEGMENTS: GaugeSegment[] = [
  { from: -100, to: -40, color: "var(--color-down)" },
  { from: -40, to: 40, color: "var(--color-ref)" },
  { from: 40, to: 100, color: "var(--color-up)" },
];
/** Price zone: bottom (green, a buying area) ≤ −50 < neutral < +50 ≤ top (red). */
export const ZONE_SEGMENTS: GaugeSegment[] = [
  { from: -100, to: -50, color: "var(--color-up)" },
  { from: -50, to: 50, color: "var(--color-mute)" },
  { from: 50, to: 100, color: "var(--color-down)" },
];

/**
 * Semicircle gauge with a needle, for values −100…+100.
 * The segment the needle is in is drawn solid, the others faded.
 */
export function Gauge({ value, segments, label, minLabel = "−100", maxLabel = "+100" }: {
  value: number; segments: GaugeSegment[]; label?: string; minLabel?: string; maxLabel?: string;
}) {
  const v = Math.max(-100, Math.min(100, value));
  const cx = 100, cy = 92, r = 76, sw = 13;
  // −100 → 180° (left), +100 → 0° (right)
  const pt = (x: number, rad = r) => {
    const a = Math.PI * (1 - (x + 100) / 200);
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = pt(from), [x2, y2] = pt(to);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  // boundary values belong to the outer segment (score +40 is BUY, zone +50 is a top), as in the badges
  const active = (v >= 0 ? [...segments].reverse().find((s) => v >= s.from) : segments.find((s) => v <= s.to)) ?? segments[0];
  const GAP = 1.6; // value units between segments
  const deg = ((v + 100) / 200) * 180;
  return (
    <svg viewBox="0 0 200 124" className="w-full" role="img" aria-label={`${label ?? "Điểm"}: ${value}`}>
      {/* track */}
      <path d={arc(-100, 100)} fill="none" stroke="var(--color-panel-2)" strokeWidth={sw} strokeLinecap="round" />
      {segments.map((s, i) => (
        <path key={i} d={arc(s.from + (i ? GAP : 0), s.to - (i < segments.length - 1 ? GAP : 0))} fill="none" stroke={s.color}
          strokeWidth={sw} strokeLinecap={i === 0 || i === segments.length - 1 ? "round" : "butt"} opacity={s === active ? 0.95 : 0.22} />
      ))}
      {/* threshold ticks */}
      {segments.slice(1).map((s, i) => {
        const [x1, y1] = pt(s.from, r - sw / 2 - 3), [x2, y2] = pt(s.from, r - sw / 2 - 9);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-mute)" strokeWidth={1.2} opacity={0.6} />;
      })}
      {/* needle: drawn pointing left, then rotated */}
      <g style={{ transform: `rotate(${deg}deg)`, transformOrigin: `${cx}px ${cy}px`, transition: "transform 700ms cubic-bezier(.2,.8,.2,1)" }}>
        <path d={`M ${cx - r + 14} ${cy} L ${cx} ${cy - 3.2} L ${cx + 9} ${cy} L ${cx} ${cy + 3.2} Z`} fill="var(--color-ink)" />
      </g>
      <circle cx={cx} cy={cy} r={6} fill="var(--color-panel)" stroke="var(--color-ink)" strokeWidth={2.5} />
      <text x={cx - r} y={cy + 17} textAnchor="middle" fontSize={9} fill="var(--color-mute)">{minLabel}</text>
      <text x={cx + r} y={cy + 17} textAnchor="middle" fontSize={9} fill="var(--color-mute)">{maxLabel}</text>
      <text x={cx} y={cy + 29} textAnchor="middle" fontSize={22} fontWeight={700} fill={active.color} className="num">
        {value}
      </text>
    </svg>
  );
}

import type { Signal } from "@/lib/types";

export function SignalBadge({ signal, size = "md" }: { signal: Signal | string; size?: "sm" | "md" | "lg" }) {
  const map: Record<string, string> = {
    BUY: "bg-up/15 text-up border-up/40",
    SELL: "bg-down/15 text-down border-down/40",
    HOLD: "bg-ref/10 text-ref border-ref/40",
  };
  const label: Record<string, string> = { BUY: "MUA", SELL: "BÁN", HOLD: "THEO DÕI" };
  const pad = size === "lg" ? "px-3 py-1 text-base" : size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border font-semibold ${pad} ${map[signal] ?? ""}`}>
      {signal} <span className="font-normal opacity-80">· {label[signal] ?? ""}</span>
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

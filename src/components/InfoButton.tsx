"use client";
// A round "i" button that shows an explanation in a popover under it (panel headers: how a table is built).
// The popover is fixed to the viewport so a narrow phone or a scrolling parent never clips it.
import { useEffect, useId, useRef, useState } from "react";

export default function InfoButton({ label, title, children }: { label: string; title?: string; children: React.ReactNode }) {
  const [at, setAt] = useState<React.CSSProperties | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null);
    };
    const shut = () => setAt(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", shut);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const r = btn.current!.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    // narrow screens: full width with an 8px margin; otherwise right-aligned under the button, never past the left edge
    setAt(window.innerWidth < 520 ? { top: r.bottom + 8, left: 8, right: 8 } : { top: r.bottom + 8, right, maxWidth: window.innerWidth - right - 8 });
  };
  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-label={label} title={label} aria-expanded={!!at} aria-controls={at ? id : undefined}
        className={`grid h-6 w-6 place-items-center rounded-full border font-serif text-[13px] font-bold italic leading-none transition-colors ${at ? "border-accent/60 bg-accent/15 text-accent" : "border-line text-mute hover:border-accent/50 hover:text-accent"}`}>
        i
      </button>
      {at && (
        <div ref={panel} id={id} role="dialog" aria-label={title ?? label} style={at}
          className="fixed z-50 max-h-[70vh] overflow-y-auto min-[520px]:w-[30rem] rounded-lg border border-line bg-panel p-4 text-xs leading-relaxed text-mute shadow-xl shadow-black/50">
          {title && <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold text-ink">{title}</h4>
            <button type="button" onClick={() => setAt(null)} aria-label="Đóng" className="text-base leading-none text-mute hover:text-ink">×</button>
          </div>}
          {children}
        </div>
      )}
    </>
  );
}

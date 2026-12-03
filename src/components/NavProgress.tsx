"use client";
// Thin progress bar at the top of the page, shown from the moment a link is clicked until the new page is on screen.
// Link clicks are picked up automatically; code that calls router.push should call startNav() first.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const EVENT = "vsl:nav-start";

export function startNav() {
  window.dispatchEvent(new Event(EVENT));
}

function isInternalNav(e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const a = (e.target as Element | null)?.closest?.("a");
  if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return false;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return false;
  return url.pathname !== location.pathname || url.search !== location.search;
}

export default function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [width, setWidth] = useState(0); // 0 = hidden
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const active = useRef(false);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const start = () => {
      if (active.current) return;
      active.current = true;
      setDone(false);
      setWidth(8);
      // creep toward 90% while waiting for the server
      timer.current = setInterval(() => setWidth((w) => (w < 90 ? w + (90 - w) * 0.08 : w)), 200);
      // safety net: a navigation to the same URL never changes it, so stop waiting after a while
      if (safety.current) clearTimeout(safety.current);
      safety.current = setTimeout(() => {
        if (!active.current) return;
        active.current = false;
        if (timer.current) clearInterval(timer.current);
        setWidth(0);
      }, 20_000);
    };
    const onClick = (e: MouseEvent) => { if (isInternalNav(e)) start(); };
    document.addEventListener("click", onClick, true); // capture: runs before Link calls preventDefault
    window.addEventListener(EVENT, start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(EVENT, start);
    };
  }, []);

  // The URL changed: the new page is rendering, so finish the bar.
  useEffect(() => {
    if (!active.current) return;
    active.current = false;
    if (timer.current) clearInterval(timer.current);
    setWidth(100);
    setDone(true);
    const t = setTimeout(() => { setWidth(0); setDone(false); }, 300);
    return () => clearTimeout(t);
  }, [pathname, search]);

  if (!width) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5" role="progressbar" aria-label="Đang tải trang">
      <div
        className="h-full bg-accent shadow-[0_0_8px_var(--color-accent)] transition-[width,opacity] duration-200 ease-out"
        style={{ width: `${width}%`, opacity: done ? 0 : 1, transitionDelay: done ? "150ms" : "0ms" }}
      />
    </div>
  );
}

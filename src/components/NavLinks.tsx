"use client";
// Header navigation: spaced pill buttons, the current section highlighted; less used sections in a "Khác" menu.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const ITEMS = [
  { href: "/", label: "Thị trường VN", match: (p: string) => p === "/" || p.startsWith("/co-phieu") },
  { href: "/bo-loc", label: "Bộ lọc", match: (p: string) => p.startsWith("/bo-loc") },
  { href: "/phai-sinh", label: "Phái sinh", match: (p: string) => p.startsWith("/phai-sinh") },
  { href: "/tin-tuc", label: "Tin tức", match: (p: string) => p.startsWith("/tin-tuc") },
  { href: "/youtuber", label: "Nhận định", match: (p: string) => p.startsWith("/youtuber") },
];
/** under "Khác" */
const MORE = [
  { href: "/us", label: "Thị trường US", match: (p: string) => p === "/us" || p.startsWith("/us/") },
  // gold, bitcoin and oil: news desk + daily "sell the rally" analysis
  { href: "/hang-hoa", label: "Hàng hóa", match: (p: string) => p.startsWith("/hang-hoa") },
];

const PILL = "shrink-0 whitespace-nowrap rounded-lg border px-2 py-1.5 transition-colors min-[360px]:px-2.5 sm:px-3";
const pillCls = (active: boolean) => `${PILL} ${active
  ? "border-accent/40 bg-accent/15 font-medium text-accent"
  : "border-line/70 bg-panel/60 text-mute hover:border-line hover:bg-panel-2 hover:text-ink"}`;

/** The nav bar scrolls sideways on phones and would clip an absolute dropdown: the panel is fixed, placed under the button. */
function More({ path }: { path: string }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = MORE.find((m) => m.match(path));
  useEffect(() => setAt(null), [path]);
  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null);
    };
    const shut = () => setAt(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("resize", shut);
    window.addEventListener("scroll", shut, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", shut);
      window.removeEventListener("scroll", shut, true);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const r = btn.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 188)) });
  };
  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={!!at}
        aria-current={current ? "page" : undefined} className={pillCls(!!current)}>
        {current ? `Khác · ${current.label}` : "Khác"} <span aria-hidden className="text-[10px] opacity-70">▾</span>
      </button>
      {at && (
        <div ref={panel} role="menu" style={{ top: at.top, left: at.left }}
          className="fixed z-50 w-[180px] rounded-lg border border-line bg-panel p-1 shadow-lg shadow-black/40">
          {MORE.map((m) => (
            <Link key={m.href} href={m.href} role="menuitem" onClick={() => setAt(null)} aria-current={m.match(path) ? "page" : undefined}
              className={`block rounded-md px-3 py-2 text-sm ${m.match(path) ? "bg-accent/15 font-medium text-accent" : "text-ink/90 hover:bg-panel-2"}`}>
              {m.label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export default function NavLinks() {
  const path = usePathname() ?? "/";
  const navRef = useRef<HTMLElement>(null);
  // on narrow phones the bar scrolls sideways: keep the current section in view
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    const l = el.offsetLeft - nav.offsetLeft, r = l + el.offsetWidth;
    if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollTo({ left: r - nav.clientWidth + 8 });
  }, [path]);
  return (
    <nav ref={navRef} className="no-scrollbar -mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1 text-[13px] sm:gap-1.5 sm:text-sm" aria-label="Điều hướng chính">
      {ITEMS.map((it) => {
        const active = it.match(path);
        return (
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined} className={pillCls(active)}>
            {it.label}
          </Link>
        );
      })}
      <More path={path} />
    </nav>
  );
}

"use client";
// Header navigation: spaced pill buttons, the current section highlighted.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ITEMS = [
  { href: "/", label: "Thị trường VN", match: (p: string) => p === "/" || p.startsWith("/co-phieu") },
  { href: "/bo-loc", label: "Bộ lọc", match: (p: string) => p.startsWith("/bo-loc") },
  { href: "/phai-sinh", label: "Phái sinh", match: (p: string) => p.startsWith("/phai-sinh") },
  { href: "/tin-tuc", label: "Tin tức", match: (p: string) => p.startsWith("/tin-tuc") },
  { href: "/youtuber", label: "YouTuber", match: (p: string) => p.startsWith("/youtuber") },
  { href: "/us", label: "Thị trường US", match: (p: string) => p === "/us" || p.startsWith("/us/") },
  // gold, bitcoin and oil: news desk + daily "sell the rally" analysis
  { href: "/hang-hoa", label: "Hàng hóa", match: (p: string) => p.startsWith("/hang-hoa") },
];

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
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1.5 transition-colors min-[360px]:px-2.5 sm:px-3 ${
              active
                ? "border-accent/40 bg-accent/15 font-medium text-accent"
                : "border-line/70 bg-panel/60 text-mute hover:border-line hover:bg-panel-2 hover:text-ink"
            }`}>
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

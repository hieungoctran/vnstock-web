"use client";
// Header navigation: spaced pill buttons, the current section highlighted.
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Thị trường", match: (p: string) => p === "/" || p.startsWith("/co-phieu") },
  { href: "/bo-loc", label: "Bộ lọc", match: (p: string) => p.startsWith("/bo-loc") },
  { href: "/phai-sinh", label: "Phái sinh", match: (p: string) => p.startsWith("/phai-sinh") },
  { href: "/tin-tuc", label: "Tin tức", match: (p: string) => p.startsWith("/tin-tuc") },
];

export default function NavLinks() {
  const path = usePathname() ?? "/";
  return (
    <nav className="flex items-center gap-1.5 text-sm" aria-label="Điều hướng chính">
      {ITEMS.map((it) => {
        const active = it.match(path);
        return (
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-lg border px-3 py-1.5 transition-colors ${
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

"use client";
// "Thị trường" has two markets: Vietnam (home page) and the US (S&P 500 at /us).
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Thị trường VN", flag: "🇻🇳", match: (p: string) => !p.startsWith("/us") },
  { href: "/us", label: "Thị trường US", flag: "🇺🇸", match: (p: string) => p.startsWith("/us") },
];

export default function MarketTabs() {
  const path = usePathname() ?? "/";
  return (
    <div className="flex gap-2" role="tablist" aria-label="Chọn thị trường">
      {TABS.map((t) => {
        const on = t.match(path);
        return (
          <Link key={t.href} href={t.href} role="tab" aria-selected={on}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm transition-colors ${
              on ? "border-accent/50 bg-accent/15 font-semibold text-accent" : "border-line bg-panel text-mute hover:border-accent/30 hover:text-ink"
            }`}>
            <span aria-hidden>{t.flag}</span>{t.label}
          </Link>
        );
      })}
    </div>
  );
}

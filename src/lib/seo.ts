// Titles, descriptions and structured data of stock pages, built from the last scan (no extra upstream call).
import type { ScoreRow } from "./cache";
import { pf } from "./format";
import { ZONE_LABEL, type Zone } from "./scoring/zone";
import { SITE_NAME, SITE_URL } from "./site";

const SIGNAL: Record<string, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Theo dõi" };
const price = (x: number, us: boolean) => (us ? `$${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `${x.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} nghìn đồng`);

export function stockDescription(code: string, name: string, s: ScoreRow | undefined, us = false): string {
  const head = `${code} (${name})`;
  if (!s) return `${head}: giá cổ phiếu, biểu đồ, chỉ số P/E, P/B, ROE, tin tức và nhận định mua bán ngắn hạn, dài hạn cập nhật mỗi ngày.`;
  const zone = s.zone ? ZONE_LABEL[s.zone as Zone] : null;
  return [
    `${head}: giá ${price(s.close, us)} (${pf(s.change_pct, 1, true)}).`,
    `Nhận định ngắn hạn: ${SIGNAL[s.short_signal] ?? s.short_signal}, dài hạn: ${SIGNAL[s.long_signal] ?? s.long_signal}${zone ? `, vùng giá: ${zone}` : ""}.`,
    s.range_pos != null ? `Giá ở ${pf(s.range_pos, 0)} biên 3 năm.` : "",
    "Biểu đồ, chỉ số, tin tức cập nhật mỗi ngày.",
  ].filter(Boolean).join(" ");
}

/** schema.org: the page, the company behind the ticker and the breadcrumb trail */
export function stockJsonLd(code: string, name: string, path: string, exchange: string, section: [string, string]) {
  const url = `${SITE_URL}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": url, url, name: `Cổ phiếu ${code} - ${name}`, inLanguage: "vi-VN", isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL }, about: { "@id": `${url}#org` } },
      { "@type": "Corporation", "@id": `${url}#org`, name, tickerSymbol: `${exchange}:${code}` },
      {
        "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
          { "@type": "ListItem", position: 2, name: section[0], item: `${SITE_URL}${section[1]}` },
          { "@type": "ListItem", position: 3, name: code, item: url },
        ],
      },
    ],
  };
}

/** the site's share image (app/opengraph-image.png), for pages that set their own openGraph (which replaces the inherited one) */
export const OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: SITE_NAME };

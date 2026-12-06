// The site's public address: links in alerts, canonical URLs, sitemap. The Railway addresses redirect here (next.config).
export const SITE_NAME = "Chungkhoan247";
const env = process.env.PUBLIC_URL?.replace(/\/$/, "");
/** PUBLIC_URL unless it still names an old Railway address */
export const SITE_URL = env && !env.includes("railway.app") ? env : "https://chungkhoan247.com";

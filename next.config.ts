import type { NextConfig } from "next";
import { SITE_URL } from "./src/lib/site";

const nextConfig: NextConfig = {
  serverExternalPackages: [],
  async redirects() {
    return [
      // one address for search engines: the Railway addresses move permanently (308, read as 301) to the site's domain.
      // API routes stay reachable there (Telegram webhook, Google sign-in callback registered on the old address).
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: ".*\\.up\\.railway\\.app" }],
        destination: `${SITE_URL}/:path`,
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

// Visitors who come through a proxy (Railway, Cloudflare Tunnel) carry forwarding headers.
// Heavy actions (market scan) stay local-only, unless the request has the SCAN_TOKEN
// or ALLOW_REMOTE_SCAN=1 is set.
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"]);

export function isRemote(h: Headers): boolean {
  if (h.has("cf-connecting-ip")) return true;
  const xff = h.get("x-forwarded-for");
  // Next's own dev server adds a loopback x-forwarded-for; a real proxy appends the client's address.
  return !!xff && !xff.split(",").every((ip) => LOOPBACK.has(ip.trim()));
}

export function canScan(h: Headers): boolean {
  const token = process.env.SCAN_TOKEN;
  if (token && h.get("x-scan-token") === token) return true;
  return process.env.ALLOW_REMOTE_SCAN === "1" || !isRemote(h);
}

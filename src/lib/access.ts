// Visitors who come through a proxy (Railway, Cloudflare Tunnel) carry forwarding headers.
// Heavy actions (market scan) stay local-only, unless the request has the SCAN_TOKEN
// or ALLOW_REMOTE_SCAN=1 is set.
export function isRemote(h: Headers): boolean {
  return h.has("cf-connecting-ip") || h.has("x-forwarded-for");
}

export function canScan(h: Headers): boolean {
  const token = process.env.SCAN_TOKEN;
  if (token && h.get("x-scan-token") === token) return true;
  return process.env.ALLOW_REMOTE_SCAN === "1" || !isRemote(h);
}

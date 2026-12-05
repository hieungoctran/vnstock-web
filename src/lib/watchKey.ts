// Watchlist / alert keys: Vietnamese stocks by their code ("FPT"), US stocks prefixed ("US:AAPL"), because both
// markets use short tickers that can collide. Usable on both server and client.
export const US_PREFIX = "US:";
export const isUsKey = (k: string) => k.startsWith(US_PREFIX);
export const usKey = (code: string) => US_PREFIX + code.toUpperCase();
/** Ticker shown to the user: "AAPL" for "US:AAPL". */
export const keyCode = (k: string) => (isUsKey(k) ? k.slice(US_PREFIX.length) : k);
/** Page of the stock on this site. */
export const keyHref = (k: string) => (isUsKey(k) ? `/us/${keyCode(k)}` : `/co-phieu/${k}`);
/** Price in the market's own format: 46,8 (thousand VND) or $581.95. */
export const keyPrice = (k: string, x: number | null | undefined) =>
  x == null || !Number.isFinite(x) ? "—"
    : isUsKey(k) ? `$${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : x.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
/** Valid key format (the stock must still be looked up in its market's list). */
export const validKey = (k: string) => (isUsKey(k) ? /^US:[A-Z]{1,5}(\.[A-Z])?$/.test(k) : /^[A-Z0-9]{3,10}$/.test(k));

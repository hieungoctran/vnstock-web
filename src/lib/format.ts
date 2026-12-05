export const nf = (x: number | null | undefined, d = 2) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("vi-VN", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const pf = (x: number | null | undefined, d = 1, sign = false) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${sign && x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%`;
/** VND to "x tỷ" */
export const ty = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: d })} tỷ`;
/** USD with a short scale: $1.25T, $3.4B, $820M */
export const usd = (x: number | null | undefined, d = 1) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  const a = Math.abs(x), s = x < 0 ? "−" : "";
  return a >= 1e12 ? `${s}$${(a / 1e12).toFixed(2)}T` : a >= 1e9 ? `${s}$${(a / 1e9).toFixed(d)}B` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(d)}M` : `${s}$${a.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
};
export const dmy =(iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

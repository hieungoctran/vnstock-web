export const nf = (x: number | null | undefined, d = 2) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toLocaleString("vi-VN", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const pf = (x: number | null | undefined, d = 1, sign = false) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${sign && x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%`;
/** VND to "x tỷ" */
export const ty = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: d })} tỷ`;
export const dmy = (iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

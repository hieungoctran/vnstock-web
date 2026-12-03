// Client-side stock search: accent-insensitive matching, ranking and highlight ranges.

export interface SearchItem {
  c: string; // code
  n: string; // company name
  sn: string; // short name
  f: string; // floor
  i: string | null; // industry
  v30: 0 | 1;
  p: number | null; // last close (thousand VND)
  ch: number | null; // change
  ss: string | null; // short-term signal
  ls: string | null; // long-term signal
  liq: number; // avg traded value VND
}

/** Lowercase and strip Vietnamese diacritics. Keeps one output char per input char, so indexes line up. */
export function fold(s: string): string {
  let out = "";
  for (const ch of s) {
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += (base === "đ" || base === "Đ" ? "d" : base[0] ?? ch).toLowerCase();
  }
  return out;
}

/**
 * Drop the legal form so a name fits: "Công ty Cổ phần Sữa Việt Nam" -> "Sữa Việt Nam",
 * "Ngân hàng TMCP Sài Gòn Thương Tín" -> "Ngân hàng Sài Gòn Thương Tín".
 */
export function shortCompany(name?: string | null): string {
  if (!name) return "";
  const s = name
    .replace(/^Ngân\s+hàng\s+(TMCP|Thương\s+mại\s+Cổ\s+phần)\s+/i, "Ngân hàng ")
    .replace(/^(Tổng\s+)?Công\s+ty\s+(Cổ\s+phần|CP)\s+/i, "")
    .replace(/^CTCP\s+/i, "")
    .replace(/\s*-\s*(CTCP|Công\s+ty\s+(Cổ\s+phần|CP))$/i, "")
    .trim();
  return s || name;
}

interface Indexed { item: SearchItem; code: string; name: string; short: string; display: string; displayF: string }

export function buildIndex(items: SearchItem[]): Indexed[] {
  return items.map((item) => {
    const n = (item.n ?? "").normalize("NFC"), sn = (item.sn ?? "").normalize("NFC");
    const display = shortCompany(n) || sn || item.c;
    return { item, code: item.c.toLowerCase(), name: fold(n), short: fold(sn), display, displayF: fold(display) };
  });
}

export interface Hit {
  item: SearchItem;
  display: string;
  codeMatch: [number, number] | null;
  nameMatches: [number, number][]; // ranges in `display`
  score: number;
}

const wordStart = (hay: string, needle: string) => hay.startsWith(needle) || hay.includes(" " + needle);

export function search(index: Indexed[], query: string, limit = 8): Hit[] {
  const q = fold(query.trim()).replace(/\s+/g, " ");
  if (!q) return [];
  const tokens = q.split(" ");
  const hits: Hit[] = [];
  for (const x of index) {
    let score = 0;
    if (x.code === q) score = 1000;
    else if (x.code.startsWith(q)) score = 800 - (x.code.length - q.length) * 10;
    else if (tokens.length === 1 && wordStart(x.displayF, q)) score = 520;
    else if (tokens.length === 1 && (wordStart(x.name, q) || wordStart(x.short, q))) score = 480;
    else if (tokens.length === 1 && q.length >= 2 && (x.displayF.includes(q) || x.name.includes(q) || x.short.includes(q))) score = 300;
    else if (tokens.length > 1) {
      const hay = `${x.code} ${x.displayF} ${x.name} ${x.short}`;
      if (tokens.every((t) => hay.includes(t))) score = 250 + (tokens.every((t) => wordStart(hay, t)) ? 100 : 0);
    }
    if (!score) continue;
    // Prefer liquid and VN30 names among equal matches.
    score += Math.min((x.item.liq ?? 0) / 1e9, 100) / 5 + (x.item.v30 ? 8 : 0);
    const codeMatch: [number, number] | null = x.code.startsWith(q) ? [0, q.length] : null;
    const nameMatches: [number, number][] = [];
    for (const t of codeMatch ? [] : tokens) {
      const at = x.displayF.indexOf(t);
      if (at >= 0) nameMatches.push([at, at + t.length]);
    }
    hits.push({ item: x.item, display: x.display, codeMatch, nameMatches, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Split text into [text, highlighted] parts for the given ranges. */
export function splitHighlight(text: string, ranges: [number, number][]): [string, boolean][] {
  if (!ranges.length) return [[text, false]];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: [string, boolean][] = [];
  let pos = 0;
  for (const [a, b] of sorted) {
    if (a < pos) continue;
    if (a > pos) out.push([text.slice(pos, a), false]);
    out.push([text.slice(a, b), true]);
    pos = b;
  }
  if (pos < text.length) out.push([text.slice(pos), false]);
  return out;
}

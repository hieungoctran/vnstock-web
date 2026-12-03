import { listScores } from "@/lib/cache";
import { getStockList } from "@/lib/providers";

export const dynamic = "force-dynamic";

/** Compact list for the client-side search box: every listed stock plus its latest scan result. */
export async function GET() {
  const [list, scores] = await Promise.all([getStockList(), Promise.resolve(listScores())]);
  const s = new Map(scores.map((x) => [x.code, x]));
  return Response.json(
    list.map((x) => {
      const r = s.get(x.code);
      return {
        c: x.code,
        n: x.companyName,
        sn: x.shortName,
        f: x.floor,
        i: x.industry ?? null,
        v30: x.indexCode === "VN30" ? 1 : 0,
        p: r?.close ?? null,
        ch: r?.change_pct ?? null,
        ss: r?.short_signal ?? null,
        ls: r?.long_signal ?? null,
        liq: r?.avg_value ?? 0,
      };
    }),
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}

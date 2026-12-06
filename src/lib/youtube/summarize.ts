// Step 2 of a video summary: Claude Haiku turns the timestamped notes (gemini.ts) into a structured summary:
// the market view, a few bullet points and each stock the speaker recommends buying, selling, holding or watching.
import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = "claude-haiku-5-5";
export const claudeEnabled = () => !!(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());

export type Action = "BUY" | "SELL" | "HOLD" | "WATCH";
export type Direction = "up" | "down" | "sideways" | "unclear";

export interface StockCall {
  code: string;
  action: Action;
  /** the speaker's reason, one sentence in Vietnamese */
  reason: string;
  /** entry / target / stop-loss as said, "" when none */
  price_note: string;
  /** where in the video it is said, seconds (0 when unknown) */
  at_sec: number;
}

export interface VideoSummary {
  /** false: the video is not about the stock market (no calls) */
  about_market: boolean;
  market: { direction: Direction; text: string };
  summary: string[];
  stocks: StockCall[];
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["about_market", "market", "summary", "stocks"],
  properties: {
    about_market: { type: "boolean" },
    market: {
      type: "object", additionalProperties: false, required: ["direction", "text"],
      properties: { direction: { type: "string", enum: ["up", "down", "sideways", "unclear"] }, text: { type: "string" } },
    },
    summary: { type: "array", items: { type: "string" } },
    stocks: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["code", "action", "reason", "price_note", "at_sec"],
        properties: {
          code: { type: "string" },
          action: { type: "string", enum: ["BUY", "SELL", "HOLD", "WATCH"] },
          reason: { type: "string" },
          price_note: { type: "string" },
          at_sec: { type: "integer" },
        },
      },
    },
  },
} as const;

const SYSTEM = `Bạn tóm tắt nhận định chứng khoán từ bản ghi chép (có mốc thời gian) của một video YouTube tiếng Việt, cho nhà đầu tư cá nhân đọc nhanh.
Quy tắc:
- Chỉ ghi lại nhận định CHÍNH NGƯỜI NÓI đưa ra. Không tự suy diễn, không thêm lời khuyên của bạn.
- market.direction: xu hướng VN-Index người nói kỳ vọng sắp tới (up = tăng, down = giảm, sideways = đi ngang/tích lũy, unclear = không nói rõ). market.text: 2–3 câu tiếng Việt về nhận định thị trường chung, kèm vùng điểm nếu có.
- summary: 3–6 gạch đầu dòng ngắn, tiếng Việt, các ý chính của video.
- stocks: mỗi mã cổ phiếu Việt Nam mà người nói đưa ra khuyến nghị rõ ràng, một dòng duy nhất cho mỗi mã:
  BUY = khuyên mua / gom / giải ngân; SELL = khuyên bán / chốt lời / cắt lỗ / hạ tỷ trọng; HOLD = khuyên tiếp tục nắm giữ; WATCH = chỉ theo dõi, chờ điểm mua.
  code: mã 3 ký tự in hoa. Bỏ qua mã chỉ được nhắc qua mà không có nhận định. Bỏ qua chỉ số (VN-Index, VN30) và mã không chắc chắn.
  reason: một câu tiếng Việt, lý do người nói đưa ra. price_note: vùng mua / mục tiêu / cắt lỗ đúng như người nói (để "" nếu không có).
  at_sec: số giây tính từ đầu video, lấy từ mốc thời gian gần nhất trong ghi chép (0 nếu không rõ).
- Nếu ghi chép là "KHÔNG LIÊN QUAN" hoặc video không bàn về chứng khoán: about_market = false, stocks rỗng.`;

let client: Anthropic | null = null;

export interface SummaryResult { summary: VideoSummary; inputTokens: number; outputTokens: number; model: string }

export async function summarizeNotes(input: { title: string; channel: string; notes: string }): Promise<SummaryResult> {
  client ??= new Anthropic();
  const msg = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> } },
    system: SYSTEM,
    messages: [{ role: "user", content: `Kênh: ${input.channel}\nTiêu đề video: ${input.title}\n\nGhi chép:\n${input.notes}` }],
  });
  if (msg.stop_reason === "refusal") throw new Error("Claude từ chối tóm tắt video này");
  if (msg.stop_reason === "max_tokens") throw new Error("Claude hết giới hạn token khi tóm tắt");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const summary = JSON.parse(text) as VideoSummary;
  return { summary, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens, model: CLAUDE_MODEL };
}

/**
 * Keep calls on real listed codes only (captions and notes mishear tickers), one per code, the first mention winning.
 * Not-about-the-market videos keep no calls.
 */
export function cleanSummary(s: VideoSummary, codes: Set<string>): VideoSummary {
  const seen = new Set<string>();
  const stocks: StockCall[] = [];
  for (const c of s.about_market ? s.stocks ?? [] : []) {
    const code = String(c.code ?? "").trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{2}$/.test(code) || !codes.has(code) || seen.has(code)) continue;
    if (!["BUY", "SELL", "HOLD", "WATCH"].includes(c.action)) continue;
    seen.add(code);
    stocks.push({ code, action: c.action, reason: String(c.reason ?? "").trim(), price_note: String(c.price_note ?? "").trim(), at_sec: Math.max(0, Math.round(Number(c.at_sec) || 0)) });
  }
  const direction: Direction = ["up", "down", "sideways", "unclear"].includes(s.market?.direction) ? s.market.direction : "unclear";
  return {
    about_market: !!s.about_market,
    market: { direction, text: String(s.market?.text ?? "").trim() },
    summary: (s.summary ?? []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8),
    stocks,
  };
}

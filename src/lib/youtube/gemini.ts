// Step 1 of a video summary: Google Gemini watches the public YouTube video (it takes a YouTube link directly) and writes
// detailed, timestamped notes of what is said. Claude then turns the notes into the structured summary (summarize.ts).
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiModel = () => process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
export const geminiEnabled = () => !!process.env.GEMINI_API_KEY?.trim();

export interface Notes { text: string; inputTokens: number; outputTokens: number; model: string }

const PROMPT = `Bạn đang xem một video/livestream tiếng Việt về chứng khoán Việt Nam.
Hãy ghi chép LẠI THẬT ĐẦY ĐỦ những gì người nói trình bày, theo thứ tự thời gian, mỗi ý một dòng, mở đầu bằng mốc thời gian dạng [mm:ss] hoặc [h:mm:ss].
Bắt buộc ghi rõ:
- Nhận định của người nói về VN-Index / thị trường chung (xu hướng, vùng hỗ trợ/kháng cự, nên tăng/giảm tỷ trọng).
- MỌI mã cổ phiếu được nhắc (viết mã in hoa 3 ký tự, ví dụ FPT, HPG) và người nói khuyên gì: mua, bán, nắm giữ, chốt lời, cắt lỗ, chỉ quan sát; kèm vùng giá mua, giá mục tiêu, giá cắt lỗ nếu có.
- Lý do người nói đưa ra cho từng nhận định.
Chỉ ghi lại lời người nói, không thêm ý kiến của bạn, không bịa mã hay con số không được nói ra. Nếu nghe không rõ mã nào, ghi "(không rõ)".
Nếu video không nói về chứng khoán, chỉ ghi một dòng: KHÔNG LIÊN QUAN.`;

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

/** Timestamped notes of a public YouTube video. Throws when Gemini can't read it (private, too long, blocked). */
export async function videoNotes(videoId: string): Promise<Notes> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("GEMINI_API_KEY chưa được cấu hình");
  const model = geminiModel();
  const r = await fetch(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ file_data: { file_uri: `https://www.youtube.com/watch?v=${videoId}` } }, { text: PROMPT }] }],
      // speech matters, not the picture: low resolution keeps a 1-hour video around 300k tokens instead of ~1M
      generationConfig: { mediaResolution: "MEDIA_RESOLUTION_LOW", maxOutputTokens: 32768, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  const j = (await r.json().catch(() => ({}))) as GeminiResponse;
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${j.error?.message ?? "lỗi không rõ"}`);
  if (j.promptFeedback?.blockReason) throw new Error(`Gemini chặn video: ${j.promptFeedback.blockReason}`);
  const c = j.candidates?.[0];
  const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error(`Gemini không trả nội dung (${c?.finishReason ?? "?"})`);
  return { text, inputTokens: j.usageMetadata?.promptTokenCount ?? 0, outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0, model };
}

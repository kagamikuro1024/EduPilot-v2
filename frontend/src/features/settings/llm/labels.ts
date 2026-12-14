// Lời của màn /settings/llm (FEAT-llm-gateway SRS 7.2–7.3). Từ kỹ thuật của AI không xuất hiện: dùng bảng dịch DESIGN.md §13.

export const TASKS: Array<{ task: string; label: string; lane: "INTERACTIVE" | "NEAR_REALTIME" | "BATCH" }> = [
  { task: "CHAT", label: "Trả lời chat riêng", lane: "INTERACTIVE" },
  { task: "CLASSIFY", label: "Phân loại câu hỏi", lane: "NEAR_REALTIME" },
  { task: "UTILITY", label: "Việc nhỏ (tóm tắt, đặt tên)", lane: "NEAR_REALTIME" },
  { task: "GRADING", label: "Chấm bài", lane: "BATCH" },
  { task: "QUESTION_GEN", label: "Sinh câu hỏi", lane: "BATCH" },
  { task: "INSIGHT", label: "Tóm tắt lớp học", lane: "BATCH" },
];
/** Tác vụ không có dòng ở «Tác vụ» (không có chuỗi dự phòng riêng) nhưng có ở mức dùng của ADMIN (`llm_audit.task`). */
const USAGE_ONLY: Record<string, string> = { DECIDE: "Quyết định nhanh", EMBEDDING: "Đánh chỉ mục tài liệu" };
export const taskLabel = (task: string) => TASKS.find((t) => t.task === task)?.label ?? USAGE_ONLY[task] ?? task;

export const LANE_LABEL: Record<string, string> = { INTERACTIVE: "Trả lời ngay", NEAR_REALTIME: "Gần thời gian thực", BATCH: "Chạy nền" };

export const TYPE_LABEL: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
  openai_compatible: "Máy chủ riêng (tương thích OpenAI)",
  fake: "Giả lập để thử",
  decision: "Mô hình quyết định",
};
export const TYPES = Object.keys(TYPE_LABEL);

/** [ƯỚC TÍNH] đồng / USD, chốt 2026-12-13. Chỗ duy nhất đổi giá USD của nhà cung cấp ra đồng ở giao diện. */
const VND_PER_USD = 26_000;
/** USD / 1 triệu token → chuỗi đồng cho ô giá. */
const usd = (perMillion: number) => String(Math.round(perMillion * VND_PER_USD));

type SuggestedModel = { model: string; kind: "chat" | "embedding" | "decision"; priceIn?: string; priceOut?: string };

/**
 * Gợi ý mô hình + giá khi THÊM nhà cung cấp (người dùng sửa được; không ghi đè giá đã lưu). Giá gốc USD / 1 triệu token, vào rồi ra, tra 2026-12-13:
 * - OpenAI: developers.openai.com/api/docs/pricing. gpt-4o-mini và gpt-4o tắt 2027-01-14 (…/deprecations).
 * - Anthropic: platform.claude.com/docs/en/about-claude/pricing. Bậc prompt ≤ 100K token; dài hơn là 0,50 / 2,50.
 *   Chỉ gợi ý Haiku 5.5: Sonnet 5.5, Opus 5.5, Fable 5.1/5.2 trả 400 với tool bắt buộc mà đầu ra có cấu trúc đang dùng.
 * - Jev: 0,042 USD vào, không tính tiền ra.
 * - Gemini: aistudio.google.com/docs/pricing. Từ 2027-01-01 thành 1,50 / 7,50.
 */
export const DEFAULT_MODELS: Record<string, SuggestedModel[]> = {
  openai: [
    { model: "gpt-4o-mini", kind: "chat", priceIn: usd(0.15), priceOut: usd(0.6) },
    { model: "gpt-4o", kind: "chat", priceIn: usd(2.5), priceOut: usd(10) },
    { model: "text-embedding-3-small", kind: "embedding", priceIn: usd(0.02) },
  ],
  anthropic: [{ model: "claude-haiku-5-5", kind: "chat", priceIn: usd(0.1), priceOut: usd(0.5) }],
  gemini: [{ model: "gemini-3.6-flash", kind: "chat", priceIn: usd(0.75), priceOut: usd(3.75) }],
  openai_compatible: [{ model: "", kind: "chat" }],
  fake: [{ model: "fake-chat", kind: "chat" }, { model: "fake-embed", kind: "embedding" }],
  decision: [{ model: "jev-1.14.0", kind: "decision", priceIn: usd(0.042) }],
};

export type Tone = "green" | "amber" | "red" | "neutral";
type StatusInput = { enabled: boolean; key_status: string; circuit: string; last_test: { ok: boolean | null; at: string | null; error_kind: string | null } };

/** Trạng thái nhà cung cấp → chữ + màu (SRS 7.2); thứ tự ưu tiên như bảng. */
export function providerStatus(p: StatusInput): { text: string; tone: Tone } {
  if (!p.enabled) return { text: "Đã tắt", tone: "neutral" };
  if (p.key_status === "unreadable") return { text: "Lỗi khoá — nhập lại khoá", tone: "red" };
  if (p.circuit === "open") return { text: "Tạm dừng do lỗi liên tiếp", tone: "amber" };
  if (p.last_test.ok === false) return { text: p.last_test.error_kind === "AUTH" ? "Lỗi xác thực" : "Kết nối lỗi", tone: "red" };
  if (p.last_test.ok === true) return { text: "Đã kết nối", tone: "green" };
  return { text: "Chưa kiểm tra", tone: "neutral" };
}

export const TEST_MESSAGE: Record<string, string> = {
  AUTH: "Khoá API không được nhà cung cấp chấp nhận. Kiểm tra lại khoá.",
  RATE_LIMIT: "Nhà cung cấp đang giới hạn tốc độ. Chờ một lúc rồi thử lại.",
  UNREACHABLE: "Không với tới máy chủ của nhà cung cấp. Kiểm tra địa chỉ và mạng rồi thử lại.",
  TIMEOUT: "Nhà cung cấp trả lời quá chậm. Thử lại sau.",
  MODEL: "Nhà cung cấp không có mô hình này. Kiểm tra lại tên mô hình.",
};
export const testMessage = (kind?: string | null, server?: string) => server || (kind && TEST_MESSAGE[kind]) || "Kiểm tra kết nối chưa thành công. Thử lại.";

const vnd = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
/** "1240000.0000" → "1.240.000 đ" (chỉ để hiển thị; không tính toán tiền ở giao diện). */
export const fmtVnd = (s: string | null | undefined) => (s == null ? "—" : `${vnd.format(Math.round(Number(s)))} đ`);
export const fmtInt = (n: number) => vnd.format(n);

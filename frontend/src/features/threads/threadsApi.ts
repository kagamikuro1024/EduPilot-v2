"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ApiError, apiClient, useCursorList } from "@/shared/data";
import { stripComments } from "@/shared/lib/markdown";
import { pollPending, type ReadMention } from "./threadsText";

export { answerLabel, THREAD_LOCK_TEXT } from "./threadsText";

// Hợp đồng thật: backend-go/api/openapi.yaml (`/courses/{id}/threads*`, `/posts/{id}/*`).
export type Author = { full_name: string; role: string; is_me: boolean; suffix?: string | null };
export type Hidden = { reason: string; auto: boolean };
export type ThreadRow = {
  id: string; title: string; preview: string; tags: string[]; week_no: number | null; author: Author;
  answer_state: "PENDING" | "VERIFIED" | "CORRECTED" | "REJECTED" | null; reply_count: number; last_activity_at: string; created_at: string; ai_state?: string;
  hidden?: Hidden | null; pinned?: boolean; edited?: boolean;
  /** Sprint 12: bài có câu trả lời hay nhất; chờ giảng viên theo SRS §6.6; số câu AI chờ duyệt (chỉ Staff). Máy chủ cũ chưa gửi thì giữ luật cũ. */
  has_best_answer?: boolean; awaiting_staff?: boolean; ai_pending_count?: number;
};
export type PostCitation = { n: number; document_id: string; title: string; page_no: number | null; snippet: string; knowledge?: boolean; thread_id?: string };
/** Trạng thái câu trả lời của AI cho một bài đã tag `@AI` (SRS §6.4): `SKIPPED` chỉ người đã tag và Staff thấy. */
export type Ask = { state: "PENDING" | "ANSWERED" | "SKIPPED"; notice: "OUT_OF_TURNS" | "NOT_FOUND" | "UNAVAILABLE" | null; can_retry: boolean; skip_reason?: string };
export type ReplyTo = { id: string; kind?: "AI" | "HUMAN"; full_name?: string | null; suffix?: string | null; gone?: boolean };
export type ThreadPost = {
  id: string; kind: "AI" | "HUMAN"; author: Author | null; body: string; verification_state: string | null; citations: PostCitation[]; version: number; created_at: string;
  confidence?: string; ai_body?: string; rejected?: boolean; hidden?: Hidden | null; edited?: boolean;
  /** Sprint 12 (SRS §6.4). `root_id`: đầu nhánh của trả lời, `null` ở bài cấp đầu (riêng `best_answer` luôn có). `body` của bài người là dạng đã thoát. */
  root_id?: string | null; reply_to?: ReplyTo | null; gone?: null; mentions?: ReadMention[]; ask?: Ask | null; is_best?: boolean;
};
/** Dòng giữ chỗ cho bài cấp đầu đã xoá hoặc ẩn khi nhánh còn trả lời: chỉ có ID, trạng thái mất và số đếm (S08). */
export type Placeholder = { id: string; gone: "DELETED" | "HIDDEN" };
export type BranchExtra = { replies?: ThreadPost[]; reply_total?: number; replies_cursor?: string | null; pending_rest?: number };
/** Một bài cấp đầu kèm ba trả lời đầu của nhánh. */
export type Branch = (ThreadPost | Placeholder) & BranchExtra;
export const isGone = (b: Branch): b is Placeholder & BranchExtra => "gone" in b && Boolean(b.gone);
export type ThreadDetail = {
  id: string; title: string; body: string; tags: string[]; week_no: number | null; author: Author; reply_count: number; created_at: string; last_activity_at: string;
  similar_of: string | null; ai_state?: string; ai_skip_reason?: string; ai_unanswered?: boolean; version?: number; hidden?: Hidden | null; pinned?: boolean; edited?: boolean;
  best_post_id?: string | null; mentions?: ReadMention[];
};
/** Một trang `GET /threads/{tid}` (SRS §6.3): `posts` là bài cấp đầu; `focus` và `best_answer` chỉ ở trang đầu. */
export type ThreadPage = {
  thread: ThreadDetail; best_answer?: ThreadPost | null; posts: Branch[]; focus?: { root_id: string; branch: Branch | null } | null; next_cursor: string | null;
};
export type ThreadView = ThreadPage;
export type Reason = { type: string; count: number };
export type Precheck = { allowed: boolean; reasons: Reason[]; redacted_text: string; redacted_title: string; personal_question: boolean };

export const REASON_LABEL: Record<string, string> = { MSSV: "MSSV", EMAIL: "Email", PHONE: "Số điện thoại", CCCD: "CCCD", NAME: "Họ tên", PERSONAL_QUESTION: "Câu hỏi riêng tư" };
export const describeReasons = (rs: Reason[]) => rs.map((r) => REASON_LABEL[r.type] ?? r.type).join(", ");
const ACRONYM = new Set(["MSSV", "CCCD"]); // viết hoa giữa câu; các loại còn lại viết thường ("1 email, 1 số điện thoại")
export const countReasons = (rs: Reason[]) =>
  rs.filter((r) => r.type !== "PERSONAL_QUESTION").map((r) => `${r.count} ${ACRONYM.has(r.type) ? r.type : (REASON_LABEL[r.type] ?? r.type).toLowerCase()}`).join(", ");

/** Đoạn trích của danh sách (US-UX91-19 AC1): bỏ ký tự đầu dòng markdown (`-`, `·`, `*`, `#`, `>`), gộp xuống dòng thành khoảng trắng, tổng ≤ 140 ký tự kèm `…`. Rỗng thì không hiện dòng. */
export function cleanExcerpt(s: string | null | undefined): string {
  const t = stripComments(s ?? "").split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*·#>]+\s*)+/, "")).join(" ").replace(/\s+/g, " ").trim();
  return t.length > 140 ? `${t.slice(0, 139).trimEnd()}…` : t;
}
export const SKIP_LABEL: Record<string, string> = { NO_CONTEXT: "Không có tài liệu liên quan", LOW_SCORE: "Tài liệu chưa đủ sát", LLM_UNAVAILABLE: "hệ thống đang gián đoạn", OUT_OF_SCOPE: "câu hỏi nằm ngoài phạm vi môn học", QUOTA: "người hỏi hết lượt trong ngày", THREAD_CAP: "câu hỏi đã đủ lượt AI trong ngày", SYSTEM_CAP: "hệ thống hết lượt trong ngày" };

export const REPORT_REASONS = [
  { value: "SPAM", label: "Spam hoặc quảng cáo" },
  { value: "OFFENSIVE", label: "Lời lẽ xúc phạm" },
  { value: "OFF_TOPIC", label: "Lạc đề" },
  { value: "PERSONAL_INFO", label: "Lộ thông tin cá nhân" },
  { value: "WRONG_ANSWER", label: "Câu trả lời sai" },
  { value: "OTHER", label: "Lý do khác" },
] as const;
export const REASON_NAME: Record<string, string> = Object.fromEntries(REPORT_REASONS.map((x) => [x.value, x.label]));
export type ModerationItem = {
  kind: "thread" | "post"; thread_id: string; post_id: string | null; title_or_excerpt: string; reports: { total: number; by_reason: Record<string, number> };
  hidden_at: string | null; hidden_by_auto: boolean; created_at: string;
};

export type ListFilter = { q: string; tag: string; week: string; state: string };
export const threadsKey = (courseId: string) => ["threads", courseId] as const;

export const useThreadList = (courseId: string, f: ListFilter) =>
  useCursorList<ThreadRow>([...threadsKey(courseId), "list", f], `/courses/${courseId}/threads`, { limit: 30, query: { q: f.q || undefined, tag: f.tag.trim().toLowerCase() || undefined, week: f.week || undefined, state: f.state || undefined } });

/** `pinned[]` chỉ có ở trang đầu và nằm ngoài `items`. */
export const pinnedOf = (pages: readonly object[] | undefined): ThreadRow[] => {
  const first = pages?.[0];
  return first && "pinned" in first && Array.isArray(first.pinned) ? first.pinned : [];
};

export const useModerationQueue = (courseId: string, status: "OPEN" | "HIDDEN") =>
  useCursorList<ModerationItem>([...threadsKey(courseId), "moderation", status], `/courses/${courseId}/moderation/queue`, {
    limit: 30, query: { status }, idOf: (m) => `${m.kind}:${m.post_id ?? m.thread_id}`,
  });

export const threadKey = (courseId: string, id: string) => [...threadsKey(courseId), "one", id] as const;
/** `focus` = bài cần mở tới (từ thông báo, `?post=`). Bài cấp đầu theo trang con trỏ; trả lời trong nhánh tải riêng (`useBranches`). Có bài của mình đang chờ AI thì tải lại mỗi 3 giây, dừng sau 2 phút (SRS §7.5). */
export function useThread(courseId: string, id: string, focus?: string) {
  const qc = useQueryClient();
  const key = [...threadKey(courseId, id), focus ?? ""];
  const q = useInfiniteQuery({
    queryKey: key,
    refetchOnWindowFocus: false,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => (await apiClient.get<ThreadPage>(`/courses/${courseId}/threads/${id}`, { signal, query: { cursor: pageParam, focus: pageParam ? undefined : focus } })).data,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: (s) => (s.state.data && pollPending(s.state.data.pages, Date.now()) ? 3000 : false),
  });
  useEffect(() => {
    // Một lượt cho câu hỏi và các nhánh đang mở, kể cả khi cache còn mới.
    const refresh = () => {
      if (document.visibilityState === "visible") {
        void qc.refetchQueries({ queryKey: threadKey(courseId, id), type: "active" }, { cancelRefetch: false });
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [qc, courseId, id]);
  const err = q.error;
  useEffect(() => {
    // con trỏ hỏng (quyền đổi giữa trang): bỏ con trỏ, tải lại từ trang đầu (S15)
    if (err instanceof ApiError && err.code === "INVALID_CURSOR") void qc.resetQueries({ queryKey: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [err]);
  return q;
}

export const useSimilar = (courseId: string, id: string) =>
  useQuery({ queryKey: [...threadsKey(courseId), "similar", id], queryFn: async ({ signal }) => (await apiClient.get<{ items: { id: string; title: string; preview: string }[] }>(`/courses/${courseId}/threads/${id}/similar`, { signal })).data.items });

/** 0.720 → "0,72" */
export const confidenceLabel = (c: string) => Number(c).toFixed(2).replace(".", ",");

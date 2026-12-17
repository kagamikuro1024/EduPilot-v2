"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/shared/data";
import { LOCK_KEY } from "./examLock";

// Hợp đồng thật: backend-go/api/openapi.yaml (`/chat/*`, `/me/exam-lock`).
export type ChatSession = { id: string; title: string | null; last_message_at: string; document_id: string | null };
export type ChatCitation = { n: number; document_id: string; title: string; page_no: number | null; snippet: string; knowledge?: boolean; thread_id?: string; /** tài liệu nguồn đã bị xoá (tên và đoạn trích đã bỏ) */ removed?: boolean };
export type ChatBlock = { kind: string; data: unknown };
/** Ticket "Nhờ giảng viên" mà sinh viên được thấy: đúng bốn trường (không độ tin cậy, người nhận, nguồn gốc). */
export type StudentTicket = { id: string; status: "OPEN" | "CLAIMED" | "ANSWERED" | "CLOSED"; created_at: string; answered_at?: string };
export type ChatMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  streaming: boolean;
  stream_status: "STREAMING" | "DONE" | "FAILED" | "CANCELLED";
  attempt: number;
  citations: ChatCitation[];
  blocks: ChatBlock[];
  low_confidence: boolean;
  degraded: boolean;
  masked_count: number;
  feedback: "HELPFUL" | "NOT_HELPFUL" | null;
  error_code: string | null;
  ticket?: StudentTicket | null;
  can_escalate?: boolean;
  created_at: string;
};

export const sessionsKey = (courseId: string) => ["chat", "sessions", courseId] as const;
export const messagesKey = (sid: string) => ["chat", "messages", sid] as const;

export const useChatSessions = (courseId: string | null) =>
  useQuery({
    queryKey: sessionsKey(courseId ?? ""),
    enabled: Boolean(courseId),
    queryFn: async ({ signal }) => (await apiClient.get<{ items: ChatSession[] }>("/chat/sessions", { query: { course_id: courseId, limit: 50 }, signal })).data.items,
  });

/** Lịch sử cũ → mới (máy chủ trả mới nhất trước) + số ticket đang mở của sinh viên ở lớp (nút nhờ giảng viên khoá khi đạt trần). */
export const useChatMessages = (sid: string | null) =>
  useQuery({
    queryKey: messagesKey(sid ?? ""),
    enabled: Boolean(sid),
    queryFn: async ({ signal }) => {
      const d = (await apiClient.get<{ items: ChatMessage[]; open_tickets?: number }>(`/chat/sessions/${sid}/messages`, { query: { limit: 100 }, signal })).data;
      return { items: d.items.slice().reverse(), openTickets: d.open_tickets ?? 0 };
    },
  });

/** Khi đang khoá, kiểm tra lại ngay lúc quay về tab, kể cả khi cache còn mới. */
export const useExamLock = (lockedPollMs = 30_000) =>
  useQuery({
    queryKey: LOCK_KEY,
    queryFn: async ({ signal }) => (await apiClient.get<{ locked: boolean; until?: string }>("/me/exam-lock", { signal })).data,
    refetchInterval: (q) => q.state.data?.locked ? lockedPollMs : 30_000,
    refetchOnWindowFocus: (q) => q.state.data?.locked ? "always" : true,
    refetchOnMount: (q) => q.state.data?.locked ? "always" : true,
  });

/**
 * Chữ đang chảy / chưa xong: bỏ dấu trích dẫn thô (`[1]`, `[1, 2]`, và `[1, ` đang dở ở cuối) — máy chủ gỡ và đánh số lại khi xong,
 * sinh viên không được thấy `[1, 2]` thoáng qua (QC dot-r «chữ thô»).
 */
export const hideRawCites = (t: string) => t.replace(/\s?\[\d{1,3}(?:\s*,\s*\d{1,3})*\s*,?\s*\]/g, "").replace(/\s?\[[\d,\s]*$/, "");

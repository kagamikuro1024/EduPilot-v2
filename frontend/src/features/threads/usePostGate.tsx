"use client";

import { useQueryClient } from "@tanstack/react-query";
import { threadWrite } from "../chat/examLock";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, apiClient, newIdempotencyKey, seedDraft } from "@/shared/data";
import { useSession } from "@/shared/session/session";
import { CrisisSupportDialog, PIIChannelDialog } from "./PIIChannelDialog";
import { countReasons, type Precheck, type Reason } from "./threadsApi";
import type { MentionRef } from "./threadsText";

type Blocked = { reasons: Reason[]; personal_question: boolean };
export type SimilarConfirmed = { thread_id: string; title: string };

/**
 * Cổng đăng bài công khai (SRS 4.9): precheck khi ngừng gõ 800 ms (một dòng báo loại thông tin, không mở hộp thoại), đăng với khoá MỚI sau mọi 4xx và khi thân đổi
 * (cùng khoá chỉ khi mất mạng / 5xx), 422 PII_DETECTED → hộp thoại đúng hai lối. Chữ trong ô soạn không bao giờ bị xoá khi lỗi.
 */
export function usePostGate<T>(o: {
  courseId: string;
  path: string;
  /** mặc định POST (đăng mới); PUT khi chủ bài sửa — cùng tường lửa PII, cùng hộp thoại hai lối */
  method?: "POST" | "PUT";
  redactLabel?: string;
  title?: string;
  /** nội dung ở dạng lưu (đã thoát, kèm dấu tag, SRS §5.7): đi vào kiểm trước và đăng */
  body: string;
  /** tag trong `body`; không có thì không gửi trường này */
  mentions?: MentionRef[];
  /** chữ người dùng thấy («@Họ Tên»): `Chuyển sang chat riêng` đổi tag thành họ tên rồi mới chuyển. Mặc định là `body`. */
  chatBody?: string;
  /** gợi ý tag đang mở: tạm dừng kiểm trước để không báo «Phát hiện họ tên» do chữ đang gõ dở (US-TH-04 AC13) */
  hold?: boolean;
  payload: Record<string, unknown>;
  /** sinh viên có chat riêng; GV / TA không (hộp thoại chỉ còn Quay lại sửa / Ẩn rồi đăng) */
  canChat: boolean;
  onPosted: (r: T) => void;
  /** nháp đã chuyển sang chat riêng → xoá nháp phía Threads */
  onSwitched: () => void;
  /** M4: sau precheck sạch (allowed, không riêng tư) hỏi «câu tương tự đã xác nhận»; chỉ khi đăng câu hỏi mới */
  suggest?: boolean;
}): { check: Precheck | null; similar: SimilarConfirmed[]; submit: (redact?: boolean) => Promise<void>; pending: boolean; error: ApiError | null; dialog: ReactNode } {
  const router = useRouter();
  const qc = useQueryClient();
  const { identity } = useSession();
  const [check, setCheck] = useState<Precheck | null>(null);
  const [similar, setSimilar] = useState<SimilarConfirmed[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [crisis, setCrisis] = useState<string | null>(null);
  const key = useRef<{ sig: string; key: string } | null>(null);
  const title = o.title ?? "";
  const suggest = o.suggest === true;
  const tags = o.mentions && o.mentions.length > 0 ? o.mentions : undefined;
  const tagKey = JSON.stringify(tags ?? null);

  useEffect(() => {
    if (o.hold || (!title.trim() && !o.body.trim())) {
      setCheck(null); // eslint-disable-line react-hooks/set-state-in-effect -- xoá hết chữ thì dòng báo biến mất
      setSimilar([]);
      return;
    }
    const c = new AbortController();
    const t = setTimeout(() => {
      apiClient.post<Precheck>(`/courses/${o.courseId}/threads/precheck`, { title, body: o.body, ...(tags && { mentions: tags }) }, { signal: c.signal }).then(
        (r) => {
          setCheck(r.data);
          // M4: chữ đang soạn đi trong THÂN (chưa qua tường lửa, không đặt trong URL); lỗi → không hiện gì
          if (!suggest || !r.data.allowed || r.data.personal_question) return setSimilar([]);
          return apiClient.post<SimilarConfirmed[]>(`/courses/${o.courseId}/threads/similar-confirmed`, { q: `${title}\n${o.body}`.trim(), ...(tags && { mentions: tags }) }, { signal: c.signal }).then(
            (s) => setSimilar(s.data),
            () => setSimilar([]),
          );
        },
        () => undefined,
      );
    }, suggest ? 600 : 800); // gợi ý «đã xác nhận» đi sau precheck: debounce 600 ms (US-GD-08 AC1); không gợi ý thì giữ 800 ms (SRS 4.9)
    return () => {
      clearTimeout(t);
      c.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tags` đi theo `tagKey`
  }, [title, o.body, o.courseId, suggest, o.hold, tagKey]);

  async function submit(redact = false) {
    setError(null);
    setPending(true);
    const sig = JSON.stringify([o.path, o.payload, redact]);
    if (key.current?.sig !== sig) key.current = { sig, key: newIdempotencyKey() };
    try {
      const send = o.method === "PUT" ? apiClient.put<T> : apiClient.post<T>;
      const idempotencyKey = key.current.key;
      const r = await threadWrite(qc, () => send(o.path, { ...o.payload, redact }, { idempotencyKey }));
      key.current = null;
      if (r) o.onPosted(r.data);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" });
      if (err.status >= 400 && err.status < 500) key.current = null; // khoá mới sau mọi 4xx; NETWORK / 5xx giữ khoá để gửi lại chỉ tạo một bài
      if (err.code === "CRISIS_SUPPORT") {
        setCrisis(err.message); // lời hỗ trợ do máy chủ soạn; không lưu gì, chữ trong ô soạn giữ nguyên
      } else if (err.code === "PII_DETECTED") {
        const d = (err.details ?? {}) as Partial<Blocked>;
        setBlocked({ reasons: d.reasons ?? [], personal_question: Boolean(d.personal_question) });
      } else {
        setError(err);
      }
    } finally {
      setPending(false);
    }
  }

  async function toPrivateChat() {
    setBlocked(null);
    setCrisis(null);
    try {
      const r = await apiClient.post<{ session_id: string; draft: { title: string; body: string } }>("/chat/sessions/from-draft", { course_id: o.courseId, title, body: o.chatBody ?? o.body });
      seedDraft(`chat:${o.courseId}:${r.data.session_id}`, r.data.draft.body, identity?.sub);
      o.onSwitched();
      router.push(`/chat?session=${r.data.session_id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" }));
    }
  }

  const dialog = (
    <>
    <CrisisSupportDialog open={crisis !== null} message={crisis ?? ""} onClose={() => setCrisis(null)} onPrivateChat={o.canChat ? () => void toPrivateChat() : undefined} />
    <PIIChannelDialog
      open={blocked !== null}
      summary={blocked ? countReasons(blocked.reasons) || "câu hỏi riêng tư" : ""}
      onClose={() => setBlocked(null)}
      onPrivateChat={o.canChat ? () => void toPrivateChat() : undefined}
      onRedactedPost={() => {
        setBlocked(null);
        void submit(true);
      }}
      redactLabel={o.redactLabel}
      redactDisabled={blocked?.personal_question ? `Nội dung vẫn có thông tin riêng tư. ${o.canChat ? "Hãy sửa bài hoặc chuyển sang chat riêng." : "Hãy sửa bài."}` : undefined}
    />
    </>
  );
  return { check, similar, submit, pending, error, dialog };
}

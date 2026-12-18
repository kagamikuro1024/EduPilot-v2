"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PanelLeftClose, ShieldCheck, ThumbsDown, ThumbsUp } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, apiClient, useAutosaveDraft, useUndoableAction } from "@/shared/data";
import { CitationList } from "@/shared/domain/CitationList";
import { useSession } from "@/shared/session/session";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { Button, Composer, EmptyState, IconButton, OverflowMenu, Page, PageHeader, PageState, Skeleton, Split } from "@/shared/ui";
import {
  hideRawCites,
  messagesKey,
  sessionsKey,
  useChatMessages,
  useChatSessions,
  useExamLock,
  type ChatBlock,
  type ChatCitation,
  type ChatMessage,
  type ChatSession,
} from "./chatApi";
import { LOCK_KEY } from "./examLock";
import { CHAT_SUGGESTIONS, ChatDock } from "./ChatDock";
import { ChatSessionSheet } from "./ChatSessionSheet";
import { StaffReplyActions } from "./StaffReplyActions";
import { TicketAction } from "./TicketAction";
import { useChatRun, type Live } from "./useChatRun";
import s from "./ChatScreen.module.css";
import r from "./RealChat.module.css";
import { formatTime, formatWhen } from "@/shared/lib/datetime";
import { useMinWidth } from "@/shared/lib/useMinWidth";
import { TODAY_KEY, type StudentToday } from "@/features/today/todayApi";
import { newUuid } from "../../shared/lib/compat";

const loadMarkdown = () => import("@/shared/domain/Markdown").then((m) => m.Markdown);
const Markdown = dynamic(loadMarkdown, { loading: () => <Skeleton lines={1} /> });

type Feedback = "HELPFUL" | "NOT_HELPFUL" | null;

// Khối dữ liệu điểm do tool trả (US-P6-09): chỉ để LLM diễn đạt, không hiển thị thô cho sinh viên.
const GRADE_BLOCKS = new Set(["grade_summary", "what_if", "grade_scheme"]);
const BLOCK_TITLE: Record<string, string> = { upcoming_events: "Lịch sắp tới", exam_schedule: "Lịch thi", attendance: "Chuyên cần", participation: "Phát biểu" };
const vnDate = (iso: unknown) => String(iso).split("-").reverse().slice(0, 2).join("/"); // "2026-11-12" → "12/11"
const vnNum = (v: unknown) => String(v).replace(".", ",");
/** Khối dữ liệu tool → các dòng «nhãn: giá trị» bằng tiếng Việt; khoá kỹ thuật và JSON không bao giờ ra màn hình (DESIGN §13). */
function blockRows(kind: string, d: Record<string, unknown>): [string, string][] {
  if (kind === "attendance") {
    const rows: [string, string][] = [["Vắng", String(d.absent)], ["Có mặt", String(d.present)], ["Muộn", String(d.late)], ["Có phép", String(d.excused)]];
    const recent = Array.isArray(d.recent_absent) ? (d.recent_absent as { date: string }[]).map((x) => vnDate(x.date)) : [];
    return recent.length ? [...rows, ["Buổi vắng gần đây", recent.join(", ")]] : rows;
  }
  if (kind === "participation") return [["Số lần phát biểu", String(d.speak_count)], ["Điểm cộng", vnNum(d.points_total)]];
  return []; // loại khối chưa có cách trình bày: câu trả lời đã đủ (nguồn tài liệu hiện ở danh sách trích dẫn)
}
const newKey = () => newUuid();

function errorLine(code: string | null, retryAfter?: number): string {
  if (code === "OVERLOADED") return retryAfter ? `AI đang bận. Thử lại sau khoảng ${retryAfter} giây.` : "AI đang bận. Thử lại sau ít giây.";
  if (code === "INTERRUPTED") return "Câu trả lời bị gián đoạn.";
  if (code === "MASK_FAILED") return "Chưa gửi được tin nhắn. Thử lại.";
  if (code === "NETWORK") return "Mất kết nối. Câu trả lời vẫn được lưu nếu AI đã trả lời xong.";
  return "AI đang gián đoạn. Thử lại sau.";
}

/** Chat riêng thật (DESIGN §14.2, SRS FEAT-private-chat-pii 4.7): phiên + lịch sử + luồng SSE có thể nối lại. */
export function RealChat({ courseId }: { courseId: string }) {
  const qc = useQueryClient();
  const { identity } = useSession();
  const params = useSearchParams();
  const [sid, setSid] = useState<string | null>(() => params.get("session")); // `/chat?session=…`: phiên mở từ "Chuyển sang chat riêng" (nháp đã đặt sẵn)
  const [sheet, setSheet] = useState(false);
  const [collapsed, setCollapsed] = useState(false); // thu gọn cột lịch sử ở ≥ 1100 px
  const wide = useMinWidth(1100);
  const splitScroll = useMinWidth(720);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [fb, setFb] = useState<Record<string, Feedback>>({});
  const [sendError, setSendError] = useState<ApiError | null>(null);
  const draft = useAutosaveDraft(`chat:${courseId}:${sid ?? "moi"}`, { userId: identity?.sub });
  const keyRef = useRef<{ text: string; key: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const followEnd = useRef(true);
  const resumed = useRef<string | null>(null);

  // điều hướng cùng route tới ?session=… (chuông «GV đã trả lời» lúc đang ở /chat): useState chỉ đọc URL một lần, nên theo URL khi nó đổi
  const urlSid = params.get("session");
  const [seenUrl, setSeenUrl] = useState(urlSid);
  if (urlSid !== seenUrl) {
    setSeenUrl(urlSid);
    if (urlSid) setSid(urlSid);
  }

  // phiên đang xem nằm trong URL: tải lại mở đúng phiên đó, nháp (khoá theo phiên) còn nguyên (UX13-19)
  useEffect(() => {
    window.history.replaceState(null, "", sid ? `/chat?session=${sid}` : "/chat");
  }, [sid]);

  const sessions = useChatSessions(courseId);
  const messages = useChatMessages(sid);
  const lock = useExamLock();
  const run = useChatRun(async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: messagesKey(sid ?? "") }), qc.invalidateQueries({ queryKey: sessionsKey(courseId) })]);
  });
  const live = run.live;
  const busy = live?.status === "streaming";
  const locked = lock.data?.locked === true;
  const until = lock.data?.until ? new Date(lock.data.until) : null;

  // tới hạn khoá thì tự mở lại
  useEffect(() => {
    if (!until) return;
    const ms = until.getTime() - Date.now(); // eslint-disable-line react-hooks/purity -- trong effect, không phải lúc render
    const t = setTimeout(() => void lock.refetch(), Math.max(1000, ms + 500));
    return () => clearTimeout(t);
  }, [until?.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = messages.data?.items ?? [];

  // phiên có tin của giảng viên đang hiện → đánh dấu đã đọc thông báo "đã trả lời" (một lần mỗi phiên; GET không ghi, SRS 6.3 mục 15a)
  const readFor = useRef<string | null>(null);
  const hasStaff = list.some((m) => staffOf(m) !== null);
  useEffect(() => {
    if (!sid || !hasStaff || readFor.current === sid) return;
    readFor.current = sid;
    void apiClient.post("/notifications/read", { link: `/chat?session=${sid}` }).catch(() => undefined);
  }, [sid, hasStaff]);
  const openTickets = messages.data?.openTickets ?? 0;
  // `Hỏi tiếp` / `Đã rõ` chỉ ở tin giảng viên MỚI NHẤT của mỗi ticket
  const lastStaff = new Set<string>();
  const seenTicket = new Set<string>();
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i].ticket;
    if (t && staffOf(list[i]) && !seenTicket.has(t.id)) {
      seenTicket.add(t.id);
      lastStaff.add(list[i].id);
    }
  }
  // lượt đang chạy có thể đã nằm trong lịch sử (phiên mới vừa tải lần đầu, quay lại cửa sổ…): câu hỏi của nó chỉ vẽ một lần
  const lastUser = list.map((m) => m.role).lastIndexOf("USER");
  const userSaved = !!live?.userText && list[lastUser]?.content === live.userText && list.slice(lastUser + 1).every((m) => m.id === live.mid || m.stream_status === "STREAMING");
  // mở lại giữa lúc đang sinh: nối lại luồng của tin STREAMING (không mất, không lặp)
  const streamingRow = list.find((m) => m.role === "ASSISTANT" && m.stream_status === "STREAMING");
  useEffect(() => {
    if (streamingRow && !live && resumed.current !== `${streamingRow.id}:${streamingRow.attempt}`) {
      resumed.current = `${streamingRow.id}:${streamingRow.attempt}`;
      void run.resume(streamingRow.id).catch(() => undefined);
    }
  }, [streamingRow?.id, streamingRow?.attempt, live]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    followEnd.current = true;
  }, [sid]);

  useEffect(() => {
    const end = endRef.current;
    const thread = end?.parentElement;
    if (!end || !thread || (!list.length && !live?.status)) return;
    // Điện thoại cuộn cả trang, desktop cuộn riêng danh sách.
    const scroller = splitScroll ? thread : window;
    const dock = thread.nextElementSibling;
    const position = () => splitScroll ? thread.scrollTop : window.scrollY;
    let previous = position();
    const track = () => {
      // Sự kiện cuộn do chính follow có thể đến sau khi nội dung đã cao thêm.
      const current = position();
      if (current === previous) return;
      const bottom = splitScroll || !dock ? thread.getBoundingClientRect().bottom : dock.getBoundingClientRect().top;
      if (end.getBoundingClientRect().bottom <= bottom + 1) followEnd.current = true;
      else if (current < previous) followEnd.current = false;
      previous = current;
    };
    // Markdown, công thức và phông chữ có thể đổi chiều cao sau token cuối.
    const follow = () => {
      if (!followEnd.current) return;
      end.scrollIntoView({ block: "end" });
      previous = position();
    };
    const observer = new ResizeObserver(follow);
    observer.observe(thread);
    for (const row of thread.children) observer.observe(row);
    scroller.addEventListener("scroll", track);
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", track);
    };
  }, [sid, list.length, live?.status, live?.mid, splitScroll]);

  async function submit() {
    const text = draft.value.trim();
    if (!text || busy || locked) return;
    followEnd.current = true;
    // Tải song song với lượt gửi, không chờ đến token đầu tiên.
    void loadMarkdown().catch(() => undefined);
    setSendError(null);
    if (keyRef.current?.text !== text) keyRef.current = { text, key: newKey() }; // gửi lại cùng chữ = cùng khoá (máy chủ chống trùng)
    try {
      let id = sid;
      if (!id) {
        id = (await apiClient.post<ChatSession>("/chat/sessions", { course_id: courseId })).data.id;
        setSid(id);
      }
      await run.send(id, text, keyRef.current.key, () => {
        draft.clear();
        keyRef.current = null;
      });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" });
      if (err.code === "EXAM_IN_PROGRESS") void qc.invalidateQueries({ queryKey: LOCK_KEY });
      setSendError(err);
    }
  }

  async function retry(mid: string) {
    followEnd.current = true;
    setSendError(null);
    try {
      await run.retry(mid);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" });
      if (err.code === "EXAM_IN_PROGRESS") void qc.invalidateQueries({ queryKey: LOCK_KEY });
      setSendError(err);
    }
  }

  const vote = useUndoableAction<{ mid: string; value: Feedback; prev: Feedback }>({
    apply: (a) => setFb((p) => ({ ...p, [a.mid]: a.value })),
    rollback: (a) => setFb((p) => ({ ...p, [a.mid]: a.prev })),
    commit: (a) => apiClient.put(`/chat/messages/${a.mid}/feedback`, { value: a.value }),
    compensate: (a) => apiClient.put(`/chat/messages/${a.mid}/feedback`, { value: a.prev }),
    label: () => "Đã ghi nhận",
    itemKey: (a) => a.mid,
  });

  const del = useUndoableAction<string>({
    apply: (id) => setHidden((p) => new Set(p).add(id)),
    rollback: (id) =>
      setHidden((p) => {
        const n = new Set(p);
        n.delete(id);
        return n;
      }),
    commit: (id) => apiClient.delete(`/chat/sessions/${id}`),
    compensate: async (id) => {
      await apiClient.post(`/chat/sessions/${id}/restore`);
      await qc.invalidateQueries({ queryKey: sessionsKey(courseId) });
    },
    label: () => "Đã xoá phiên",
    itemKey: (id) => id,
  });

  const items = (sessions.data ?? []).filter((x) => !hidden.has(x.id));
  const open = (id: string | null) => {
    run.clear();
    setSid(id);
    setSheet(false);
    setSendError(null);
  };

  const noSessions = sessions.isSuccess && items.length === 0; // chưa có phiên: một cột, không khối rỗng thứ hai trong cột phiên (E2)
  const showEmpty = !sid || (messages.isSuccess && list.length === 0 && !live);
  const hasMessages = (!!sid && list.length > 0) || !!live;
  const today = useQuery({
    queryKey: [...TODAY_KEY, "/me/today"],
    enabled: showEmpty && !live,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => (await apiClient.get<StudentToday>("/me/today", { signal })).data,
  });
  const rec = today.data?.recommended;
  const fromToday = rec && suggestionOf(rec);
  const suggestions = fromToday ? [fromToday, ...CHAT_SUGGESTIONS] : CHAT_SUGGESTIONS;
  const empty = showEmpty && !live;


  return (
    <Page kind="work">
      <PageHeader title="Chat riêng" secondary={hasMessages ? [{ label: "Phiên mới", onClick: () => open(null) }] : undefined} />
      {del.node}
      {sessions.isError && <ApiErrorNotice error={sessions.error} onRetry={() => void sessions.refetch()} />}
      <Split
        ratio="list-detail-flat"
        fill={splitScroll}
        detailOpen
        listCollapsed={collapsed || noSessions || sessions.isError}
        pending={sessions.isPending}
        main={
          <nav className={s.history} data-part="chat-history" aria-label="Phiên trước">
            <div className={r.historyHead}>
              <p className={s.historyLabel}>Phiên trước</p>
              <IconButton label="Thu gọn lịch sử" size="sm" onClick={() => setCollapsed(true)}><PanelLeftClose aria-hidden /></IconButton>
            </div>
            <SessionList items={items} current={sid} loading={sessions.isPending} onOpen={open} onDelete={(id) => void del.run(id)} />
          </nav>
        }
        aside={
          <div className={s.convo} data-part="chat-pane">

          {!noSessions && !sessions.isError && (<button type="button" className={`${s.sessionsBtn} ${collapsed ? r.showSessions : ""}`} data-part="chat-sessions-button" onClick={() => (wide ? setCollapsed(false) : setSheet(true))} aria-haspopup={wide ? undefined : "dialog"}>
            Phiên trước ({items.length})
          </button>)}
            <div className={`${s.inner} ${empty ? s.empty : ""}`} data-part="chat-inner">
              <PageState
                query={sid && !(busy && messages.isPending) ? messages : undefined}
                loading={
                  <div className={s.thread} data-part="chat-thread">
                    <Skeleton lines={2} />
                    <Skeleton lines={4} />
                  </div>
                }
              >
                <div className={s.thread} data-part="chat-thread" aria-live="polite">
                  {empty ? (
                    <div className={s.intro}>
                      <EmptyState title="Hỏi bất cứ điều gì về lớp này" />
                      <p className={s.introText}>Phiên chat này chỉ bạn đọc được.</p>
                    </div>
                  ) : (
                    <>
                      {list.map((m) => (live?.mid === m.id ? null : <Row key={m.id} m={m} fb={fb[m.id] ?? m.feedback} onVote={(v) => void vote.run({ mid: m.id, value: v, prev: fb[m.id] ?? m.feedback })} onRetry={() => void retry(m.id)} disabled={busy || locked} openTickets={openTickets} userId={identity?.sub} lastStaff={lastStaff.has(m.id)} onTicket={() => void qc.invalidateQueries({ queryKey: messagesKey(sid ?? "") })} />))}
                      {live && <LiveRow live={userSaved ? { ...live, userText: null } : live} onRetry={live.mid ? () => void retry(live.mid!) : undefined} />}
                    </>
                  )}
                  {vote.node}
                  <div ref={endRef} className={s.end} />
                </div>
              </PageState>

              <ChatDock suggestions={empty && !locked ? suggestions : undefined} onPick={draft.setValue}>
                {locked && (
                  <p className={r.lock} role="status">
                    Chat tạm khóa trong lúc bạn làm bài thi.{until ? ` Dùng lại được sau ${formatTime(until)}.` : ""}
                  </p>
                )}
                <Composer
                  value={draft.value}
                  onChange={draft.setValue}
                  onSubmit={() => void submit()}
                  busy={busy}
                  onStop={() => void run.stop()}
                  disabled={locked}
                  placeholder="Hỏi về bài học, điểm, lịch…"
                  label="Câu hỏi của bạn"
                  error={sendError ? sendError.userMessage : undefined}
                  onRetry={sendError && sendError.code !== "DAILY_LIMIT_REACHED" && sendError.code !== "AI_DAILY_LIMIT" ? () => void submit() : undefined}
                />
              </ChatDock>
            </div>
          </div>
        }
      />

      <ChatSessionSheet open={sheet} onClose={() => setSheet(false)} onNew={hasMessages ? () => open(null) : undefined}>
        {sheet && <SessionList items={items} current={sid} loading={sessions.isPending} onOpen={open} onDelete={(id) => void del.run(id)} />}
      </ChatSessionSheet>
    </Page>
  );
}

function SessionList({ items, current, loading, onOpen, onDelete }: { items: ChatSession[]; current: string | null; loading: boolean; onOpen: (id: string) => void; onDelete: (id: string) => void }) {
  if (loading) return <Skeleton lines={3} />;
  if (items.length === 0) return null; // không phiên: cột phiên đóng (noSessions), không khối rỗng thứ hai
  return (
    <ul className={r.sheetList}>
      {items.map((x) => (
        <li key={x.id} className={r.rowActions}>
          <button type="button" className={[s.historyItem, r.rowMain, current === x.id ? s.historyOn : ""].join(" ")} aria-current={current === x.id ? "true" : undefined} aria-pressed={current === x.id} onClick={() => onOpen(x.id)}>
            <span className={`${s.historyTitle} ${r.clamp}`}>{x.title ?? "Cuộc trò chuyện mới"}</span>
            <span className={s.historyMeta}>{formatWhen(x.last_message_at)}</span>
          </button>
          <OverflowMenu label={`Thao tác với phiên ${x.title ?? ""}`} items={[{ label: "Xoá", danger: true, onSelect: () => onDelete(x.id) }]} />
        </li>
      ))}
    </ul>
  );
}

/** Gợi ý từ việc đầu bảng của «Hôm nay»: chỉ các loại việc trợ lý trả lời được bằng dữ liệu của lớp; loại khác không gợi ý. */
function suggestionOf(rec: { kind: string; title: string }): string | null {
  if (rec.kind === "EXAM_RESULT") return `Bài ${rec.title.replace(/^Điểm bài thi /, "").replace(/ đã công bố$/, "")} tôi được mấy điểm?`;
  if (rec.kind === "ASSIGNMENT_DUE") return `${rec.title.replace(/^Nộp /, "")} hạn nộp khi nào?`;
  if (rec.kind === "EXAM_UPCOMING" || rec.kind === "EXAM_OPEN") return "Lịch thi của lớp khi nào?";
  return null;
}

function Row({ m, fb, onVote, onRetry, disabled, openTickets, onTicket, userId, lastStaff }: { m: ChatMessage; fb: Feedback; onVote: (v: Feedback) => void; onRetry: () => void; disabled: boolean; openTickets: number; onTicket: () => void; userId?: string; lastStaff: boolean }) {
  if (m.role === "USER") return <div className={s.fromSv}><p className={s.who}>Bạn</p><p className={s.text}>{m.content}</p></div>;
  const staff = staffOf(m);
  if (staff) {
    return (
      <div className={s.fromAi} data-part="staff-answer">
        <p className={s.who}>{staff.role === "TEACHER" ? "Giảng viên" : "Trợ giảng"} · {staff.full_name}</p>
        <p className={r.plain}>{m.content}</p>
        {lastStaff && m.ticket && <StaffReplyActions ticket={m.ticket} userId={userId} onChanged={onTicket} locked={disabled} />}
      </div>
    );
  }
  const failed = m.stream_status === "FAILED";
  const cancelled = m.stream_status === "CANCELLED";
  return (
    <div className={s.fromAi}>
      <p className={s.who}>Trợ lý AI</p>
      <Masked n={m.masked_count} />
      {m.content && <Markdown math source={m.content} formatText={m.stream_status === "DONE" ? undefined : hideRawCites} />}
      <Blocks blocks={m.blocks} />
      <Citations items={m.citations} />
      {m.low_confidence && m.stream_status === "DONE" && <Unsure />}
      {(failed || cancelled) && (
        <div className={r.actions}>
          <span>{cancelled ? "Đã dừng." : errorLine(m.error_code)}</span>
          <Button size="sm" onClick={onRetry} disabled={disabled}>Thử lại</Button>
        </div>
      )}
      {m.stream_status === "DONE" && (
        <div className={s.feedback}>
          <button type="button" className={s.linkBtn} aria-pressed={fb === "HELPFUL"} onClick={() => onVote(fb === "HELPFUL" ? null : "HELPFUL")}>
            <ThumbsUp aria-hidden />
            Hữu ích
          </button>
          <button type="button" className={s.linkBtn} aria-pressed={fb === "NOT_HELPFUL"} onClick={() => onVote(fb === "NOT_HELPFUL" ? null : "NOT_HELPFUL")}>
            <ThumbsDown aria-hidden />
            Không hữu ích
          </button>
          <TicketAction m={m} openTickets={openTickets} onChanged={onTicket} locked={disabled} />
        </div>
      )}
    </div>
  );
}

/** Tin do giảng viên / trợ giảng viết (khối `ticket` có `answered_by`): không phải AI nên không có "Hữu ích" và không trích dẫn. */
function staffOf(m: ChatMessage): { full_name: string; role: string } | null {
  for (const b of m.blocks) {
    const d = b.data as { answered_by?: { full_name?: string; role?: string } } | null;
    if (b.kind === "ticket" && d?.answered_by?.full_name) return { full_name: d.answered_by.full_name, role: d.answered_by.role ?? "" };
  }
  return null;
}

function LiveRow({ live, onRetry }: { live: Live; onRetry?: () => void }) {
  const done = live.status === "done";
  return (
    <>
      {live.userText && <div className={s.fromSv}><p className={s.who}>Bạn</p><p className={`${s.text} ${r.enter}`}>{live.userText}</p></div>}
      <div className={s.fromAi} data-part="chat-live">
        <p className={s.who}>Trợ lý AI</p>
        <Masked n={live.masked} />
        <Blocks blocks={live.blocks} />
        {live.text ? (
          <Markdown math source={live.text} formatText={done ? undefined : hideRawCites} className={live.status === "streaming" ? s.streaming : undefined} />
        ) : live.status === "streaming" && <p className={s.who}>{live.stage === "searching" ? "Đang tìm trong tài liệu…" : "Đang trả lời…"}</p>}
        {done && <Citations items={live.citations} />}
        {done && live.low && <Unsure />}
        {live.status === "cancelled" && <div className={r.actions}><span>Đã dừng.</span></div>}
        {live.status === "failed" && (
          <div className={r.actions} role="alert">
            <span>{errorLine(live.error?.code ?? null, live.error?.retryAfter)}</span>
            {onRetry && <Button size="sm" onClick={onRetry}>Thử lại</Button>}
          </div>
        )}
      </div>
    </>
  );
}

/** Dưới ngưỡng tự tin: một câu nhạt, không biểu tượng cảnh báo; ticket tự mở thì dòng trạng thái ở ngay dưới (TicketAction). */
function Unsure() {
  return <p className={s.who} data-part="unsure">AI chưa đủ chắc chắn về câu này</p>;
}

function Masked({ n }: { n: number }) {
  const [why, setWhy] = useState(false);
  if (n <= 0) return null;
  return (
    <>
      <p className={s.privacy}>
        <ShieldCheck aria-hidden />
        Đã ẩn {n} thông tin cá nhân trước khi gửi cho AI
        <button type="button" className={s.linkBtn} onClick={() => setWhy((v) => !v)} aria-expanded={why}>
          Tìm hiểu
        </button>
      </p>
      {why && <p className={s.privacyWhy}>Tên, mã số sinh viên, email và số điện thoại được thay bằng ký hiệu trước khi gửi cho AI, rồi hiện lại cho bạn.</p>}
    </>
  );
}

function Blocks({ blocks }: { blocks: ChatBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        const data = b.data && typeof b.data === "object" ? (b.data as Record<string, unknown>) : {};
        if (Object.keys(data).length === 0 || GRADE_BLOCKS.has(b.kind)) return null; // điểm: số nằm trong câu trả lời (code đưa vào, LLM chỉ diễn đạt) — không dựng bảng khoá / JSON thô

        if ((b.kind === "exam_schedule" || b.kind === "upcoming_events") && Array.isArray(data.events)) {
          // Lịch (US-P8-03): mỗi sự kiện một dòng "Thứ Hai, 21/09 · 14:00 · Tên · Địa điểm" (giờ đã định dạng ở máy chủ).
          const evs = data.events as { title: string; starts: string; location?: string }[];
          return (
            <section key={i} className={s.block} aria-label={BLOCK_TITLE[b.kind]} data-part="calendar-block">
              <h3 className={r.blockTitle}>{BLOCK_TITLE[b.kind]}</h3>
              <ul className={r.events}>
                {evs.map((e, j) => (
                  <li key={j}>
                    <span className={r.when}>{e.starts}</span> {e.title}{e.location ? ` · ${e.location}` : ""}
                  </li>
                ))}
              </ul>
            </section>
          );
        }
        const lines = blockRows(b.kind, data);
        if (lines.length === 0) return null;
        return (
          <section key={i} className={s.block} aria-label={BLOCK_TITLE[b.kind]}>
            <h3 className={r.blockTitle}>{BLOCK_TITLE[b.kind]}</h3>
            <dl className={r.list}>
              {lines.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </>
  );
}

function Citations({ items }: { items: ChatCitation[] }) {
  if (!items || items.length === 0) return null;
  return (
    <CitationList
      items={items.map((c) =>
        c.removed
          ? { id: String(c.n), n: c.n, title: "Nguồn đã gỡ" }
          : {
              id: String(c.n),
              n: c.n,
              title: c.title,
              page: c.page_no ?? undefined,
              excerpt: (
                <>
                  {c.snippet}{" "}
                  {!c.knowledge && (
                    <Link href={`/library/${c.document_id}`} className={s.linkBtn}>
                      Xem tài liệu
                    </Link>
                  )}
                  {c.knowledge && c.thread_id && (
                    <Link href={`/threads/${c.thread_id}`} className={s.linkBtn}>
                      Xem hỏi đáp
                    </Link>
                  )}
                </>
              ),
            },
      )}
    />
  );
}

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, ApiErrorNotice, apiClient, useAutosaveDraft, useIdempotentMutation, useSSE } from "@/shared/data";
import { timeAgo } from "@/shared/lib/timeAgo";
import { useSession } from "@/shared/session/session";
import { ActionList, ActionRow, Button, Composer, EmptyState, InlineNotice, Page, PageHeader, PageState, Panel, SegmentedControl, Skeleton, Split, StatusText } from "@/shared/ui";
import { KnowledgeBox } from "./KnowledgeBox";
import { ticketsKey, useHasAnyTicket, useTicketDetail, useTicketList, waitLabel, type InboxFilter, type TicketDetail, type TicketRow, type TicketStatus } from "./inboxApi";
import s from "./RealInbox.module.css";
import { formatTime } from "@/shared/lib/datetime";

const FILTERS: Array<{ value: InboxFilter; label: string }> = [
  { value: "open", label: "Đang chờ" },
  { value: "claimed", label: "Đã nhận" },
  { value: "answered", label: "Đã trả lời" },
  { value: "all", label: "Tất cả" },
];

const STATUS: Record<TicketStatus, { label: string; tone: "red" | "amber" | "green" | "neutral" }> = {
  OPEN: { label: "Đang chờ", tone: "red" },
  CLAIMED: { label: "Đã nhận", tone: "amber" },
  ANSWERED: { label: "Đã trả lời", tone: "green" },
  CLOSED: { label: "Đã đóng", tone: "neutral" },
};


const DISMISS: Array<{ value: string; label: string }> = [
  { value: "OUT_OF_SCOPE", label: "Ngoài phạm vi" },
  { value: "DUPLICATE", label: "Trùng câu đã trả lời" },
  { value: "NEED_MORE_INFO", label: "Cần thêm thông tin" },
];

type ClaimLoss = { version: number; winner?: string; name: string; at?: string };

/** Hộp thư hỗ trợ thật (SRS FEAT-escalation-notify 7.3): danh sách 380 px | chi tiết; ≤ 1100 px là danh sách → chi tiết qua `?ticket=`. */
export function RealInbox({ courseId }: { courseId: string }) {
  const { identity } = useSession();
  const [filter, setFilter] = useState<InboxFilter>("open");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const picked = params.get("ticket");
  const qc = useQueryClient();
  const list = useTicketList(courseId, filter);
  const listRef = useRef<HTMLElement>(null);
  const saved = useRef({ page: 0, list: 0 });

  // chuông báo có câu hỏi mới / người khác nhận: làm tươi danh sách (không chờ vòng thăm dò)
  useSSE("notification", () => void qc.invalidateQueries({ queryKey: ticketsKey }), { invalidateKeys: [ticketsKey] });

  const rows = list.items;
  // phiếu đang xem giữ nguyên khi rời bộ lọc hiện tại (vừa nhận → không còn "Đang chờ"; người khác nhận trước): không về màn trống giữa lúc đọc thông báo / soạn
  const [lastSel, setLastSel] = useState<TicketRow | null>(null);
  const found = rows.find((t) => t.id === picked) ?? (picked ? undefined : rows[0]);
  if (found && (found.id !== lastSel?.id || found.status !== lastSel.status)) setLastSel(found); // điều chỉnh state ngay lúc render (mẫu React cho state suy ra)
  // vị trí phiếu trong danh sách lần cuối còn thấy: phiếu vừa nhận / trả lời rời bộ lọc thì phiếu "kế" là phiếu đang nằm đúng vị trí đó
  const [lastIdx, setLastIdx] = useState(0);
  const foundIdx = rows.findIndex((t) => t.id === found?.id);
  if (foundIdx >= 0 && foundIdx !== lastIdx) setLastIdx(foundIdx);
  const selected = found ?? (!picked || lastSel?.id === picked ? (lastSel ?? undefined) : undefined);
  const detail = useTicketDetail(selected?.course.id, selected?.id);
  // Chi tiết có thể bị gỡ khi GET lỗi. Giữ guard theo phiếu cho tới khi GET xác nhận quyền đã đổi.
  const [claimLosses, setClaimLosses] = useState<Record<string, ClaimLoss>>({});
  const fresh = detail.isSuccess ? detail.data.ticket : undefined;
  const loss = fresh ? claimLosses[fresh.id] : undefined;
  const sameWinner = fresh?.status === "CLAIMED" && !!loss?.winner && fresh.claimed_by?.id === loss.winner;
  if (fresh && loss && fresh.version > loss.version && !sameWinner) {
    const next = { ...claimLosses };
    delete next[fresh.id];
    setClaimLosses(next);
  }

  useEffect(() => {
    if (!picked || selected || !list.isSuccess || list.isFetching) return;
    // Phiếu từ lớp trước không có trong danh sách mới: bỏ đúng tham số này, không thêm mục Back.
    const url = new URL(window.location.href);
    if (url.pathname !== pathname || url.searchParams.get("ticket") !== picked) return;
    url.searchParams.delete("ticket");
    window.history.replaceState(null, "", url);
  }, [picked, selected, pathname, list.isSuccess, list.isFetching]);

  function open(id: string) {
    saved.current = { page: window.scrollY, list: listRef.current?.parentElement?.scrollTop ?? 0 };
    router.push(`${pathname}?ticket=${encodeURIComponent(id)}`, { scroll: false });
  }
  function backToList() {
    router.push(pathname, { scroll: false });
  }
  useLayoutEffect(() => {
    if (picked) {
      window.scrollTo({ top: 0 });
      return;
    }
    window.scrollTo({ top: saved.current.page });
    if (listRef.current?.parentElement) listRef.current.parentElement.scrollTop = saved.current.list; // ngăn cuộn là ngăn danh sách của Split
  }, [picked]);

  // J / K chọn dòng kế / trước (không khi đang gõ)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "r") {
        const box = document.querySelector<HTMLTextAreaElement>("[data-part=inbox-reply] textarea");
        if (box) {
          e.preventDefault();
          box.focus();
        }
        return;
      }
      const i = rows.findIndex((r) => r.id === selected?.id);
      if (e.key === "j" && i >= 0 && i < rows.length - 1) open(rows[i + 1].id);
      if (e.key === "k" && i > 0) open(rows[i - 1].id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, selected?.id]);

  const chooseFilter = (next: InboxFilter) => {
    setLastSel(null); // đổi bộ lọc: không giữ phiếu cũ
    setFilter(next);
    if (picked) backToList();
  };
  const filterBar = <SegmentedControl label="Lọc câu hỏi" value={filter} onChange={chooseFilter} options={FILTERS} />;
  const hasRows = rows.length > 0 || !!selected;
  const anyTicket = useHasAnyTicket(courseId, !hasRows && list.isSuccess && filter !== "all");
  const filteredEmpty = <EmptyState title="Không có câu hỏi trong bộ lọc này" action={<Button onClick={() => chooseFilter("all")}>Bỏ lọc</Button>} />;

  return (
    <Page kind="work">
      <PageHeader title="Hộp thư hỗ trợ" />
      <PageState
        query={list}
        isEmpty={() => false}
        loading={<Panel><Skeleton lines={10} /></Panel>}
      >
        {hasRows ? (
          <Split
            ratio="list-detail"
            fill
            detailOpen={!!picked && !!selected}
            main={
              <section className={s.list} data-part="inbox-list" aria-label="Danh sách câu hỏi" ref={listRef}>
                {filterBar}
                {rows.length === 0 ? (
                  filteredEmpty
                ) : (
                  <ActionList label="Câu hỏi cần xử lý">
                    {rows.map((t) => (
                      <Row key={t.id} t={t} showCourse={courseId === "all"} selected={t.id === selected?.id} onSelect={() => open(t.id)} />
                    ))}
                  </ActionList>
                )}
                {list.hasNextPage && (
                  <Button onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>Xem thêm</Button>
                )}
              </section>
            }
            aside={
              <section className={s.detail} data-part="inbox-detail" aria-label="Chi tiết câu hỏi">
                {selected ? (
                  <>
                    <Button className={s.back} variant="text" size="sm" icon={<ArrowLeft aria-hidden />} onClick={backToList}>Hộp thư</Button>
                    {detail.isPending ? <Skeleton lines={8} /> : detail.isError ? (
                      <ApiErrorNotice error={detail.error} onRetry={() => void detail.refetch()} showTechnical />
                    ) : (
                      <TicketPanel key={detail.data.ticket.id} d={detail.data} me={identity?.sub} loss={loss} onClaimLost={(id, conflict) => setClaimLosses((prev) => ({ ...prev, [id]: conflict }))} onNext={() => { const i = rows.findIndex((r) => r.id === selected.id); const next = i >= 0 ? rows[i + 1] : rows[lastIdx]; if (next) open(next.id); }} />
                    )}
                  </>
                ) : (
                  <EmptyState title="Chọn một câu hỏi để xem" />
                )}
              </section>
            }
          />
        ) : (
          <div className={s.bare}>
            {filterBar}
            {filter !== "all" && anyTicket.isPending ? <Skeleton lines={5} />
              : filter !== "all" && anyTicket.isError ? <ApiErrorNotice error={anyTicket.error} onRetry={() => void anyTicket.refetch()} showTechnical />
              : anyTicket.data && filter !== "all" ? filteredEmpty : <EmptyState title="Chưa có câu hỏi cần xử lý" />}
          </div>
        )}
      </PageState>
    </Page>
  );
}

function Row({ t, showCourse, selected, onSelect }: { t: TicketRow; showCourse: boolean; selected: boolean; onSelect: () => void }) {
  return (
    <ActionRow
      data={{ "data-ticket-id": t.id }}
      tone={t.sla_stage >= 2 && t.status === "OPEN" ? "red" : STATUS[t.status].tone}
      selected={selected}
      onSelect={onSelect}
      title={
        <span className={s.rowHead}>
          <span className={s.rowName}>{t.student.full_name}</span>
          <span className={s.rowTime}>{waitLabel(t.age_minutes)}</span>
        </span>
      }
      context={<span className={s.clamp}>{t.question_preview}</span>}
      meta={
        <span className={s.rowMeta}>
          {STATUS[t.status].label}
          {t.status === "CLAIMED" && t.claimed_by ? ` · ${t.claimed_by.full_name}` : ""}
          {showCourse ? ` · ${t.course.class_code}` : ""}
        </span>
      }
    />
  );
}

function TicketPanel({ d, me, loss, onClaimLost, onNext }: {
  d: TicketDetail;
  me?: string;
  loss?: ClaimLoss;
  onClaimLost: (id: string, loss: ClaimLoss) => void;
  onNext: () => void;
}) {
  const t = d.ticket;
  const qc = useQueryClient();
  const base = `/courses/${t.course.id}/tickets/${t.id}`;
  const draft = useAutosaveDraft(`ticket:${t.id}`, { userId: me });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const blocked = !!loss && t.version <= loss.version;
  const mine = t.claimed_by?.id === me;
  const refresh = () => qc.invalidateQueries({ queryKey: ticketsKey });

  async function act(path: string, body?: object) {
    if (busy || blocked) return;
    setBusy(true);
    setErr(null);
    try {
      await apiClient.post(`${base}/${path}`, { ...body, version: t.version });
      setClosing(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "TICKET_ALREADY_CLAIMED") {
        const d = (e.details ?? {}) as { claimed_by?: { id?: string; full_name?: string }; claimed_at?: string };
        setClosing(false);
        onClaimLost(t.id, { version: t.version, winner: d.claimed_by?.id, name: d.claimed_by?.full_name ?? "Người khác", at: d.claimed_at });
      } else setErr(e);
    } finally {
      setBusy(false);
      void refresh(); // 409 (người khác đã nhận) cũng cần dữ liệu mới
    }
  }

  const answer = useIdempotentMutation((text: string, key: string) => apiClient.post(`${base}/answer`, { body: text, version: t.version }, { idempotencyKey: key }));
  async function send(retry = false): Promise<boolean> {
    setErr(null);
    try {
      await (retry ? answer.retry() : answer.mutate(draft.value.trim())); // gửi lại dùng LẠI khoá Idempotency: không tạo tin thứ hai
      draft.clear();
      void refresh();
      return true;
    } catch (e) {
      setErr(e);
      if (e instanceof ApiError && e.code !== "PII_IN_ANSWER" && e.status !== 0) void refresh();
      return false;
    }
  }
  const sendErr = err instanceof ApiError && (err.code === "PII_IN_ANSWER" || err.code === "NETWORK" || err.status >= 500) ? err : null;

  const finished = t.status === "ANSWERED" || t.status === "CLOSED";
  const claimedByOther = t.status === "CLAIMED" && !mine;
  const canClaim = !blocked && t.status === "OPEN";
  const canRelease = !blocked && t.status === "CLAIMED" && mine;
  const canReply = canRelease || (!blocked && t.status === "ANSWERED");

  return (
    <>
      <header className={s.detailHead}>
        <h3 className="ep-item-title">{t.student.full_name}</h3>
        <p className="ep-meta"><StatusText tone={STATUS[t.status].tone}>{STATUS[t.status].label}</StatusText> · {waitLabel(t.age_minutes)}</p>
      </header>

      <div className={s.info}>
        {d.question && <p className={s.question}>{d.question.content}</p>}
        {d.ai_answer && (
          <p className={s.answer}>
            {d.ai_answer.content}
            {d.ai_answer.confidence ? <span className="ep-meta"> · Độ tin cậy {Number(d.ai_answer.confidence).toFixed(2).replace(".", ",")}</span> : null}
          </p>
        )}
      </div>

      {d.transcript.length > 0 && (
        <div className={s.reply}>
          {d.transcript.map((m) => (
            <div key={m.id}>
              <p className={s.answer}>{m.content}</p>
              <p className="ep-meta">{m.author === "student" ? t.student.full_name : m.author.full_name} · {timeAgo(m.created_at)}</p>
            </div>
          ))}
        </div>
      )}

      {finished && <KnowledgeBox t={t} state={d.knowledge} onChanged={() => void refresh()} />}

      {t.status !== "CLOSED" && (
        <div
          className={`${s.reply} ${s.dock}`}
          data-part="inbox-reply"
          onKeyDownCapture={(e) => {
            // ⌘↵ / Ctrl+↵: gửi rồi sang ticket kế
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canReply && draft.value.trim() && !answer.pending) {
              e.preventDefault();
              void send().then((ok) => ok && onNext());
            }
          }}
        >
          {(loss || claimedByOther) && (
            <InlineNotice tone="warning" compact>
              {loss ? `${loss.name} đã nhận${loss.at ? ` lúc ${formatTime(loss.at)}` : ""}.` : `${t.claimed_by?.full_name} đã nhận.`}
            </InlineNotice>
          )}
          {canClaim && (
            <div className={s.claimRow}>
              <Button onClick={() => void act("claim")} disabled={busy}>Nhận</Button>
              <Button variant="text" onClick={() => setClosing(!closing)} disabled={busy}>Đóng không trả lời</Button>
            </div>
          )}
          {canReply && (
            <Composer
              label="Câu trả lời gửi sinh viên"
              value={draft.value}
              onChange={draft.setValue}
              onSubmit={() => void send()}
              busy={answer.pending}
              submitLabel="Gửi trả lời"
              submitTitle="⌘↵ · Ctrl+↵"
              placeholder="Trả lời ngắn gọn, đúng việc sinh viên hỏi…"
              error={sendErr?.userMessage}
              onRetry={sendErr && sendErr.code !== "PII_IN_ANSWER" ? () => void send(true) : undefined}
            />
          )}
          {canRelease && (
            <div className={s.claimRow}>
              <Button variant="text" onClick={() => void act("release")} disabled={busy}>Bỏ nhận</Button>
              <Button variant="text" onClick={() => setClosing(!closing)} disabled={busy}>Đóng không trả lời</Button>
            </div>
          )}
          {closing && (canClaim || canRelease) && (
            <div className={s.claimRow} role="group" aria-label="Lý do đóng">
              {DISMISS.map((x) => (
                <Button key={x.value} variant="secondary" size="sm" onClick={() => void act("dismiss", { reason: x.value })} disabled={busy}>{x.label}</Button>
              ))}
            </div>
          )}
          {err != null && !sendErr && <ApiErrorNotice error={err} showTechnical />}
          {finished && t.answered_by && <p className="ep-meta">{t.answered_by.full_name} đã trả lời.</p>}
        </div>
      )}
    </>
  );
}

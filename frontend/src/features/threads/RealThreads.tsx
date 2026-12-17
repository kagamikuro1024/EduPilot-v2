"use client";

import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { useQueryClient } from "@tanstack/react-query";
import { Pin, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import { useExamLock } from "@/features/chat/chatApi";
import { cursorPagination, useAutosaveDraft } from "@/shared/data";
import { useSession } from "@/shared/session/session";
import { Button, DataTable, Drawer, EmptyState, Field, Input, InlineNotice, Page, PageHeader, PageState, Panel, Select, Skeleton, StatusText, Tabs } from "@/shared/ui";
import { useMinWidth } from "@/shared/lib/useMinWidth";
import { answerLabel, REASON_NAME, THREAD_LOCK_TEXT, cleanExcerpt, describeReasons, pinnedOf, threadsKey, useModerationQueue, useThreadList, type ThreadRow, type ThreadView } from "./threadsApi";
import { isEmptyDraft, personName, plainText, roleLabel, rowBadge, serialize, threadErrorText } from "./threadsText";
import { MentionTextarea } from "./MentionTextarea";
import { useMentionDraft } from "./useMentionDraft";
import { useSlow } from "./useSlow";
import { usePostGate } from "./usePostGate";
import r from "./RealThreads.module.css";
import { formatTime, formatWhen } from "@/shared/lib/datetime";

const WEEKS = Array.from({ length: 20 }, (_, i) => String(i + 1));

/** Threads thật (DESIGN §14.3): danh sách là chính, soạn tại chỗ sau `Đặt câu hỏi`. */
export function RealThreads({ courseId }: { courseId: string }) {
  const { role } = useSession();
  const search = useSearchParams();
  const tag = search.get("tag") ?? "";
  const [filter, setFilter] = useState({ q: "", week: "", state: "" });
  const [draft, setDraft] = useState({ from: tag, value: tag });
  const topic = draft.from === tag ? draft.value : tag;
  const topicInput = useRef<HTMLInputElement>(null);
  const composingTopic = useRef(false);
  const wide = useMinWidth(1100);
  const [sheet, setSheet] = useState(false);
  const [composing, setComposing] = useState(false);
  const staff = role === "teacher" || role === "ta";
  const [moderation, setModeration] = useState(search.get("view") === "moderation");
  const list = useThreadList(courseId, { ...filter, tag });
  const pinned = pinnedOf(list.data?.pages);
  const qc = useQueryClient();
  const activeFilters = [filter.q, tag, filter.week, filter.state].filter(Boolean).length;
  // một trạng thái chiếm ≥ 80 % thì nêu một lần ở đầu danh sách, chỉ hàng khác trạng thái mới mang nhãn (US-UX91-19 AC2); chỉ áp cho "Chờ xác nhận"
  const rows = [...pinned, ...list.items];
  const pendingCount = rows.filter((t) => t.answer_state === "PENDING" && !t.has_best_answer).length;
  const pendingMajor = rows.length > 0 && pendingCount >= rows.length * 0.8;
  const pendingLabel = answerLabel("PENDING", staff).text;
  const topics = [...new Set(rows.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b, "vi"));
  const topicList = useId();
  // API khớp thẻ chính xác. Giữ nguồn gợi ý trong khi gõ tiền tố.
  const applyTopic = (value: string) => {
    if (composingTopic.current) return;
    const next = value.trim();
    setDraft({ from: tag, value: next });
    const url = new URL(window.location.href);
    if ((url.searchParams.get("tag") ?? "") === next) return;
    if (next) url.searchParams.set("tag", next);
    else url.searchParams.delete("tag");
    window.history.replaceState(null, "", url);
  };
  const closeFilters = () => {
    composingTopic.current = false;
    applyTopic(topicInput.current?.value ?? topic);
    setSheet(false);
  };
  const fetchMore = () => void list.fetchNextPage();
  const fields = (
    <div className={r.filters} role="search">
      <Field label="Tìm theo tiêu đề">{(id) => <Input id={id} value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} placeholder="Ví dụ: cảnh báo học vụ" />}</Field>
      <Field label="Chủ đề">{(id) => (
        <Input ref={topicInput} id={id} list={topicList} value={topic} placeholder="Ví dụ: tcp"
          onChange={(e) => {
            const value = e.target.value;
            setDraft({ from: tag, value });
            if (topics.includes(value)) applyTopic(value);
          }}
          onBlur={(e) => { if (wide || sheet) applyTopic(e.target.value); }}
          onCompositionStart={() => { composingTopic.current = true; }}
          onCompositionEnd={() => { composingTopic.current = false; }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) applyTopic(e.currentTarget.value); }}
        />
      )}</Field>
      <datalist id={topicList}>{topics.map((tag) => <option key={tag} value={tag} />)}</datalist>
      <Field label="Tuần">
        {(id) => (
          <Select id={id} value={filter.week} onChange={(e) => setFilter({ ...filter, week: e.target.value })}>
            <option value="">Mọi tuần</option>
            {WEEKS.map((w) => <option key={w} value={w}>Tuần {w}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Trạng thái">
        {(id) => (
          <Select id={id} value={filter.state} onChange={(e) => setFilter({ ...filter, state: e.target.value })}>
            <option value="">Mọi trạng thái</option>
            <option value="pending">{pendingLabel}</option>
            <option value="verified">Đã xác nhận</option>
            <option value="none">Chưa có câu trả lời</option>
          </Select>
        )}
      </Field>
    </div>
  );

  return (
    <Page kind="work">
      <PageHeader title="Hỏi đáp công khai" primary={!composing ? { label: "Đặt câu hỏi", onClick: () => setComposing(true) } : undefined} />
      <div className={r.detail}>
        {staff && <Tabs label="Chế độ xem" value={moderation ? "mod" : "all"} onChange={(v) => setModeration(v === "mod")} options={[{ value: "all", label: "Câu hỏi" }, { value: "mod", label: "Cần xem" }]} />}
        {staff && moderation && <ModerationQueue courseId={courseId} />}
        {composing && (
          <Panel>
            <Composer courseId={courseId} canChat={role === "student"} onCancel={() => setComposing(false)} onPosted={() => { setComposing(false); void qc.invalidateQueries({ queryKey: threadsKey(courseId) }); }} />
          </Panel>
        )}
        {!(staff && moderation) && <>{wide ? fields : (
          <>
            <Button variant="secondary" className={r.filterToggle} icon={<SlidersHorizontal aria-hidden />} onClick={() => setSheet(true)}>
              Bộ lọc{activeFilters > 0 ? ` · ${activeFilters}` : ""}
            </Button>
            <Drawer sheet open={sheet} onClose={closeFilters} title="Bộ lọc" footer={<Button variant="primary" onClick={closeFilters}>Xong</Button>}>
              {fields}
            </Drawer>
          </>
        )}
        <Panel fault={list.isError && !list.isFetchNextPageError && rows.length === 0 ? <ApiErrorNotice error={list.error} showTechnical={staff} onRetry={() => void list.refetch()} /> : null}>
          <PageState
            query={list}
            isEmpty={() => rows.length === 0}
            loading={<Skeleton lines={5} />}
            empty={
              <EmptyState title={activeFilters > 0 ? "Không có câu hỏi nào khớp" : "Chưa có câu hỏi nào"} />
            }
          >
            {pendingMajor && <p className={r.majority}>{pendingCount} câu {pendingLabel.toLowerCase()}</p>}
            <ul className={r.rows} data-part="thread-list">
              {pinned.map((t) => <li key={t.id} data-part="pinned-row"><Row t={t} staff={staff} hideLabel={pendingMajor} /></li>)}
              {list.items.map((t) => <li key={t.id}><Row t={t} staff={staff} hideLabel={pendingMajor} /></li>)}
            </ul>
            {list.isFetchNextPageError ? (
              <InlineNotice tone="danger" compact action={<Button size="sm" onClick={fetchMore}>Thử lại</Button>}>Chưa tải được</InlineNotice>
            ) : list.hasNextPage && <Button onClick={fetchMore} loading={list.isFetchingNextPage}>Tải thêm</Button>}
          </PageState>
        </Panel></>}
      </div>
    </Page>
  );
}

function Row({ t, staff, hideLabel }: { t: ThreadRow; staff: boolean; hideLabel: boolean }) {
  const badge = rowBadge(t, staff);
  const label = badge && !(hideLabel && !t.has_best_answer && t.answer_state === "PENDING") ? badge : null;
  const preview = cleanExcerpt(t.preview);
  const roleText = roleLabel(t.author.role);
  return (
    <div className={r.row}>
      <Link href={`/threads/${t.id}`} prefetch={false} className={r.rowLink}>
        <span className={r.rowTitle}>{t.pinned && <Pin className={r.pin} aria-label="Đã ghim" />}<span>{t.title}</span></span>
        {preview && <p className={r.preview}>{preview}</p>}
      </Link>
      <span className={r.chevron} aria-hidden>›</span>
      <div className={r.meta}>
        <span>{personName(t.author)}</span>
        {roleText && <span>{roleText}</span>}
        {t.week_no !== null && <span>Tuần {t.week_no}</span>}
        {t.tags.map((x) => <span key={x}>#{x}</span>)}
        {t.hidden && <StatusText tone="amber">Đã ẩn</StatusText>}
        {label && <StatusText tone={label.tone}>{label.text}</StatusText>}
        {staff && (t.ai_pending_count ?? 0) > 0 && <StatusText tone="amber">{t.ai_pending_count} chờ xác nhận</StatusText>}
        <span>{formatWhen(t.last_activity_at)}</span>
      </div>
    </div>
  );
}

function Composer({ courseId, canChat, onCancel, onPosted }: { courseId: string; canChat: boolean; onCancel: () => void; onPosted: () => void }) {
  const { identity } = useSession();
  const title = useAutosaveDraft(`thread:${courseId}:title`, { userId: identity?.sub });
  const body = useMentionDraft(`thread:${courseId}:body`, identity?.sub);
  const [hold, setHold] = useState(false);
  const sent = serialize(body.draft);
  const [week, setWeek] = useState("");
  const [tags, setTags] = useState("");
  const lock = useExamLock(5_000);
  const locked = lock.data?.locked === true;
  const until = lock.data?.until ? new Date(lock.data.until) : null;
  const tagList = tags.split(",").map((x) => x.trim()).filter(Boolean);
  const gate = usePostGate<ThreadView>({
    courseId,
    path: `/courses/${courseId}/threads`,
    title: title.value,
    body: sent.body,
    mentions: sent.mentions,
    chatBody: plainText(body.draft),
    hold,
    payload: { title: title.value, body: sent.body, tags: tagList, week_no: week ? Number(week) : null, ...(sent.mentions.length > 0 && { mentions: sent.mentions }) },
    canChat,
    suggest: true,
    onPosted: () => {
      title.clear();
      body.clear();
      onPosted();
    },
    onSwitched: () => {
      title.clear();
      body.clear();
    },
  });
  const empty = !title.value.trim() || isEmptyDraft(body.draft);
  const slow = useSlow(gate.pending, 800);
  return (
    <form className={r.composer} onSubmit={(e) => { e.preventDefault(); if (!empty && !locked) void gate.submit(false); }} data-part="thread-form">
      <Field label="Tiêu đề" required>{(id) => <Input id={id} value={title.value} onChange={(e) => title.setValue(e.target.value)} maxLength={200} disabled={locked} />}</Field>
      {gate.similar.length > 0 && (
        <ul className={r.similar} data-part="similar-confirmed" aria-label="Đã có câu trả lời xác nhận">
          {gate.similar.map((x) => (
            <li key={x.thread_id}>
              <Link href={`/threads/${x.thread_id}`} prefetch={false}>{x.title}</Link> <StatusText tone="green">Đã xác nhận</StatusText>
            </li>
          ))}
        </ul>
      )}
      <Field label="Nội dung" required>{(id) => <MentionTextarea id={id} rows={5} value={body.draft} onChange={body.setDraft} courseId={courseId} disabled={locked} onOpenChange={setHold} />}</Field>
      <div className={r.composerRow}>
        <Field label="Thẻ">{(id) => <Input id={id} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Ví dụ: tcp, mã hoá" disabled={locked} />}</Field>
        <Field label="Tuần">
          {(id) => (
            <Select id={id} value={week} onChange={(e) => setWeek(e.target.value)} disabled={locked}>
              <option value="">Không chọn</option>
              {WEEKS.map((w) => <option key={w} value={w}>Tuần {w}</option>)}
            </Select>
          )}
        </Field>
      </div>
      {gate.check && !gate.check.allowed && (
        <p className={r.noticeLine} role="status" data-part="pii-notice">Phát hiện {describeReasons(gate.check.reasons)}</p>
      )}
      {locked && <p className={r.noticeLine} role="status">{THREAD_LOCK_TEXT}{until ? ` Dùng lại được sau ${formatTime(until)}.` : ""}</p>}
      {!locked && gate.error && (
        <InlineNotice tone="danger" compact action={<Button size="sm" onClick={() => void gate.submit(false)}>Đăng lại</Button>}>{threadErrorText(gate.error)}</InlineNotice>
      )}
      <div className={r.actions}>
        <Button type="submit" variant="primary" disabled={empty || locked || gate.pending}>Đăng</Button>
        <Button variant="ghost" onClick={onCancel}>Huỷ</Button>
        {slow && <StatusText tone="neutral">Đang kiểm tra</StatusText>}
      </div>
      {gate.dialog}
    </form>
  );
}

export { Composer as ThreadComposer };

function ModerationQueue({ courseId }: { courseId: string }) {
  const [status, setStatus] = useState<"OPEN" | "HIDDEN">("OPEN");
  const q = useModerationQueue(courseId, status);
  return (
    <Panel>
      <Tabs label="Trạng thái báo cáo" value={status} onChange={setStatus} options={[{ value: "OPEN", label: "Chờ xem" }, { value: "HIDDEN", label: "Đã ẩn" }]} />
      <PageState query={q} isEmpty={() => q.items.length === 0} loading={<Skeleton lines={4} />} empty={<EmptyState title="Không có bài nào cần xem" />}>
        <DataTable
          caption="Bài bị báo cáo"
          rows={q.items}
          rowKey={(m) => `${m.kind}:${m.post_id ?? m.thread_id}`}
          rowHref={(m) => `/threads/${m.thread_id}`}
          pagination={cursorPagination(q)}
          columns={[
            { key: "t", header: "Nội dung", primary: true, render: (m) => m.title_or_excerpt },
            { key: "k", header: "Loại", render: (m) => (m.kind === "thread" ? "Câu hỏi" : "Bình luận") },
            { key: "n", header: "Báo cáo", render: (m) => `${m.reports.total} · ${Object.keys(m.reports.by_reason).map((k) => REASON_NAME[k] ?? k).join(", ")}` },
            { key: "s", header: "Trạng thái", mobileLabel: "", render: (m) => (m.hidden_at ? (m.hidden_by_auto ? "Tự ẩn" : "Đã ẩn") : "Đang hiện") },
            { key: "d", header: "Lúc", mobileLabel: "", render: (m) => formatWhen(m.created_at) },
          ]}
        />
      </PageState>
    </Panel>
  );
}

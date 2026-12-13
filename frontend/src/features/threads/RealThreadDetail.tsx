"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, apiClient, useAutosaveDraft } from "@/shared/data";
import { CitationList, Markdown } from "@/shared/domain";
import { useSession } from "@/shared/session/session";
import { Button, Field, InlineNotice, OverflowMenu, Page, PageHeader, PageState, Panel, PanelSection, Skeleton, StatusText, Textarea } from "@/shared/ui";
import { answerLabel, SKIP_LABEL, confidenceLabel, describeReasons, threadKey, useSimilar, useThread, type ThreadPost } from "./threadsApi";
import { EditForm, HiddenNotice, PostMenu } from "./ThreadModeration";
import { usePostGate } from "./usePostGate";
import r from "./RealThreads.module.css";
import { formatWhen } from "@/shared/lib/datetime";


/** Chi tiết thread thật (DESIGN §14.4): câu hỏi, bài AI kèm nguồn và nhãn xác nhận, bình luận, thread tương tự; Staff có Xác nhận / Chỉnh sửa / Loại cạnh bản nháp. */
export function RealThreadDetail({ courseId, id }: { courseId: string; id: string }) {
  const { role } = useSession();
  const q = useThread(courseId, id);
  const similar = useSimilar(courseId, id);
  const staff = role === "teacher" || role === "ta";
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const th = q.data?.thread;
  const locked = q.data?.posts.some((p) => p.kind === "AI" && (p.verification_state === "VERIFIED" || p.verification_state === "CORRECTED")) ?? false;
  return (
    <Page kind="read">
      <PageHeader title={q.data?.thread.title ?? "Câu hỏi"} back={{ href: "/threads", label: "Tất cả câu hỏi" }} />
      <PageState query={q} loading={<Panel><Skeleton lines={5} /></Panel>}>
        {q.data && (
          <Panel>
            <PanelSection>
              <div className={r.question} data-part="thread-question">
                <div className={r.headRow}>
                  <div className={r.headMeta}>
                    <span className={r.who}>{q.data.thread.author.full_name}</span>
                    <span>{formatWhen(q.data.thread.created_at)}</span>
                    {q.data.thread.week_no !== null && <span>Tuần {q.data.thread.week_no}</span>}
                    {q.data.thread.tags.map((t) => <span key={t}>#{t}</span>)}
                    {q.data.thread.edited && <span>đã sửa</span>}
                  </div>
                  {th && (
                    <PostMenu
                      courseId={courseId}
                      target={{ kind: "thread", id, version: th.version ?? 1 }}
                      mine={th.author.is_me}
                      staff={staff}
                      hidden={th.hidden}
                      pinned={th.pinned}
                      canEdit={!locked}
                      replyCount={th.reply_count}
                      onEdit={() => setEditing(true)}
                      onDeleted={() => router.push("/threads")}
                    />
                  )}
                </div>
                {th?.hidden && <HiddenNotice hidden={th.hidden} staff={staff} />}
                {editing && th ? (
                  <EditForm courseId={courseId} target={{ kind: "thread", id, version: th.version ?? 1 }} title={th.title} tags={th.tags} weekNo={th.week_no} body={th.body} canChat={role === "student"} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
                ) : (
                  <Markdown source={q.data.thread.body} />
                )}
                {staff && q.data.thread.ai_state === "SKIPPED" && <p className={r.collapsed}>Trợ lý AI chưa trả lời: {SKIP_LABEL[q.data.thread.ai_skip_reason ?? ""] ?? "không đủ tin cậy"}</p>}
                {!staff && q.data.thread.ai_unanswered && <p className={r.collapsed}>Trợ lý AI chưa trả lời câu hỏi này.</p>}
              </div>
            </PanelSection>
            {q.data.posts.length > 0 && (
              <PanelSection>
                <ul className={r.posts} data-part="thread-posts">
                  {q.data.posts.map((p) => <li key={p.id}>{p.kind === "AI" ? <AiPost courseId={courseId} threadId={id} p={p} staff={staff} /> : <HumanPost courseId={courseId} p={p} staff={staff} canChat={role === "student"} />}</li>)}
                </ul>
              </PanelSection>
            )}
            <PanelSection><Reply courseId={courseId} threadId={id} canChat={role === "student"} /></PanelSection>
            {similar.data && similar.data.length > 0 && (
              <PanelSection title="Câu hỏi tương tự">
                <ul className={r.similar}>
                  {similar.data.map((s) => <li key={s.id}><Link href={`/threads/${s.id}`}>{s.title}</Link></li>)}
                </ul>
              </PanelSection>
            )}
          </Panel>
        )}
      </PageState>
    </Page>
  );
}

function HumanPost({ courseId, p, staff, canChat }: { courseId: string; p: ThreadPost; staff: boolean; canChat: boolean }) {
  const [editing, setEditing] = useState(false);
  const target = { kind: "post" as const, id: p.id, version: p.version };
  return (
    <div className={r.post}>
      <div className={r.headRow}>
        <div className={r.headMeta}>
          <span className={r.who}>{p.author?.full_name}</span>
          {p.author && p.author.role !== "STUDENT" && <span>{p.author.role === "TEACHER" ? "Giảng viên" : p.author.role === "TA" ? "Trợ giảng" : ""}</span>}
          <span>{formatWhen(p.created_at)}</span>
          {p.edited && <span>đã sửa</span>}
        </div>
        <PostMenu courseId={courseId} target={target} mine={p.author?.is_me ?? false} staff={staff} hidden={p.hidden} canEdit onEdit={() => setEditing(true)} />
      </div>
      {p.hidden && <HiddenNotice hidden={p.hidden} staff={staff} />}
      {editing ? <EditForm courseId={courseId} target={target} body={p.body} canChat={canChat} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} /> : <Markdown source={p.body} />}
    </div>
  );
}

function AiPost({ courseId, threadId, p, staff }: { courseId: string; threadId: string; p: ThreadPost; staff: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.body);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const state = p.verification_state ?? "PENDING";
  const label = answerLabel(state, staff);
  const ok = state === "VERIFIED" || state === "CORRECTED";
  const base = `/courses/${courseId}/posts/${p.id}`;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setEditing(false);
      await qc.invalidateQueries({ queryKey: threadKey(courseId, threadId) });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" }));
    } finally {
      setBusy(false);
    }
  }

  if (p.rejected) {
    return <p className={r.collapsed}>Đã loại câu trả lời của Trợ lý AI</p>;
  }
  return (
    <div className={[r.post, r.ai, ok ? r.aiOk : ""].join(" ")} data-part="ai-post">
      <div className={r.head}>
        <span className={r.who}>Trợ lý AI</span>
        <span className={ok ? r.ok : r.muted}>{label.text}</span>
        {staff && p.confidence !== undefined && <span>Độ tin cậy {confidenceLabel(p.confidence)}</span>}
        <PostMenu courseId={courseId} target={{ kind: "post", id: p.id, version: p.version }} mine={false} staff={staff} hidden={p.hidden} canEdit={false} onEdit={() => undefined} />
      </div>
      {p.hidden && <HiddenNotice hidden={p.hidden} staff={staff} />}
      {editing ? (
        <>
          <Field label="Bản sửa">{(fid) => <Textarea id={fid} rows={6} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          <div className={r.actions}>
            <Button variant="primary" disabled={busy || !text.trim()} onClick={() => void act(() => apiClient.put(`${base}/correct`, { body: text, version: p.version }))}>Lưu bản sửa</Button>
            <Button variant="ghost" onClick={() => { setEditing(false); setText(p.body); }}>Huỷ</Button>
          </div>
        </>
      ) : (
        <Markdown source={p.body} />
      )}
      {p.citations.length > 0 && (
        <CitationList items={p.citations.map((c) => ({ id: String(c.n), title: c.title, page: c.page_no ?? undefined, excerpt: <>{c.snippet}{!c.knowledge && <>{" "}<Link href={`/library/${c.document_id}`}>Xem tài liệu</Link></>}{c.knowledge && c.thread_id && <>{" "}<Link href={`/threads/${c.thread_id}`}>Xem hỏi đáp</Link></>}</> }))} />
      )}
      {staff && !editing && (
        <div className={r.actions}>
          {state !== "VERIFIED" && <Button disabled={busy} onClick={() => void act(() => apiClient.post(`${base}/verify`))}>Xác nhận</Button>}
          <Button variant="ghost" disabled={busy} onClick={() => { setText(p.body); setEditing(true); }}>Chỉnh sửa</Button>
          <OverflowMenu items={[{ label: "Loại khỏi tri thức", danger: true, onSelect: () => void act(() => apiClient.post(`${base}/reject`)) }]} />
        </div>
      )}
      {error && <InlineNotice tone="danger" compact>{error.code === "VERSION_CONFLICT" ? "Có người vừa sửa câu trả lời này. Tải lại để xem bản mới." : error.userMessage}</InlineNotice>}
    </div>
  );
}

function Reply({ courseId, threadId, canChat }: { courseId: string; threadId: string; canChat: boolean }) {
  const qc = useQueryClient();
  const { identity } = useSession();
  const draft = useAutosaveDraft(`thread:${courseId}:${threadId}:reply`, { userId: identity?.sub });
  const gate = usePostGate<ThreadPost>({
    courseId,
    path: `/courses/${courseId}/threads/${threadId}/posts`,
    body: draft.value,
    payload: { body: draft.value },
    canChat,
    onPosted: () => {
      draft.clear();
      void qc.invalidateQueries({ queryKey: threadKey(courseId, threadId) });
    },
    onSwitched: () => draft.clear() });
  return (
    <form className={r.composer} onSubmit={(e) => { e.preventDefault(); if (draft.value.trim()) void gate.submit(false); }} data-part="reply-form">
      <Field label="Bình luận">{(fid) => <Textarea id={fid} rows={3} value={draft.value} onChange={(e) => draft.setValue(e.target.value)} />}</Field>
      {gate.check && !gate.check.allowed && <p className={r.noticeLine} role="status" data-part="pii-notice">Phát hiện {describeReasons(gate.check.reasons)}</p>}
      {gate.error && <InlineNotice tone="danger" compact action={<Button size="sm" onClick={() => void gate.submit(false)}>Đăng lại</Button>}>{gate.error.userMessage}</InlineNotice>}
      <div className={r.actions}>
        <Button type="submit" variant="primary" disabled={!draft.value.trim() || gate.pending}>Đăng</Button>
        {draft.status === "saved" && <StatusText>Đã lưu nháp</StatusText>}
      </div>
      {gate.dialog}
    </form>
  );
}

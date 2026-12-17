"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useExamLock } from "@/features/chat/chatApi";
import { ApiError, ApiErrorNotice } from "@/shared/data";
import { CitationList } from "@/shared/domain";
import { formatWhen } from "@/shared/lib/datetime";
import { useSession } from "@/shared/session/session";
import { Button, InlineNotice, Page, PageHeader, PageState, Panel, PanelSection, Skeleton, StatusText } from "@/shared/ui";
import { SKIP_LABEL, threadKey, useSimilar, useThread, isGone } from "./threadsApi";
import { mergeTop, personName, replyFound, replyLost, roleLabel, threadErrorText, type ReplyState, type ReplyTarget } from "./threadsText";
import { EditForm, HiddenNotice, PostMenu } from "./ThreadModeration";
import { BranchItem, CommentBox, DetailProvider, LostReply, citationItems, type DetailCtx } from "./ThreadPosts";
import { ThreadBody } from "./ThreadBody";
import r from "./RealThreads.module.css";

/**
 * Chi tiết thread thật (DESIGN §14.4, SRS FEAT-thread-discussion §7.1): câu hỏi, câu trả lời hay nhất, thảo luận theo nhánh (bình luận cấp đầu kèm ba trả lời đầu),
 * ô Bình luận, thread tương tự. Staff có Xác nhận / Chỉnh sửa / Loại cạnh bản nháp AI và `Chọn câu hay nhất` ở menu của bài.
 * `?post=` (từ chuông) → `focus`: mở nhánh chứa bài đó, cuộn tới và tô vạch mực.
 */
export function RealThreadDetail({ courseId, id }: { courseId: string; id: string }) {
  const { role, realCourses } = useSession();
  const search = useSearchParams();
  const post = search.get("post") ?? undefined;
  const [jump, setJump] = useState<{ from?: string; value?: string }>({ from: post, value: post });
  const focus = jump.from === post ? jump.value : post; // đổi `?post=` (bấm chuông ngay tại trang này) thì bỏ chỗ đã nhảy tới
  const [lit, setLit] = useState<string>();
  const q = useThread(courseId, id, focus);
  const similar = useSimilar(courseId, id);
  const lock = useExamLock(5_000);
  const qc = useQueryClient();
  const staff = role === "teacher" || role === "ta";
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [reply, setReplyState] = useState<ReplyState>(null);
  const setReply = useCallback((to: ReplyTarget | null) => setReplyState(to && { to, lost: false }), []);
  const loseReply = useCallback((id: string) => setReplyState((s) => replyLost(s, id)), []);
  const findReply = useCallback((id: string) => setReplyState((s) => replyFound(s, id)), []);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [follow, setFollow] = useState(false);
  const pages = q.data?.pages;
  const first = pages?.[0];
  const th = first?.thread;
  const best = first?.best_answer ?? null;
  const top = useMemo(() => mergeTop(pages ?? []), [pages]);
  const examLocked = lock.data?.locked === true;
  const archived = realCourses?.find((c) => c.id === courseId)?.status === "ARCHIVED"; // lớp lưu trữ: máy chủ chặn mọi thao tác ghi
  // chỉ câu AI ĐẦU (ở đầu câu hỏi) đã xác nhận mới khoá sửa câu hỏi; câu AI trong nhánh không khoá (US-TH-06 AC4)
  const locked = top.some((b) => !isGone(b) && b.kind === "AI" && !b.root_id && (b.verification_state === "VERIFIED" || b.verification_state === "CORRECTED"));
  const canEditThread = !locked && !examLocked && !archived && !th?.best_post_id;

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (follow && hasNextPage && !isFetchingNextPage) void fetchNextPage(); // vừa đăng bình luận cấp đầu: đọc nốt tới bài mới nhất
  }, [follow, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const focusId = lit ?? focus;
  const scrolled = useRef<string>(undefined);
  useEffect(() => {
    if (!focusId || scrolled.current === focusId || !first) return;
    const el = document.getElementById(`post-${focusId}`);
    if (!el) return; // bài nằm sau vị trí 100 hoặc chưa tải: chỉ mở câu hỏi và nhánh (TLR-7)
    scrolled.current = focusId;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  }, [focusId, first, top]);

  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: threadKey(courseId, id) }), [qc, courseId, id]);
  const ctx: DetailCtx = {
    courseId,
    threadId: id,
    staff,
    canChat: role === "student",
    examLocked,
    archived,
    bestId: th?.best_post_id ?? null,
    threadVersion: th?.version ?? 1,
    reply,
    setReply,
    loseReply,
    findReply,
    focusId,
    revealed,
    afterReply: (rootId) => {
      setRevealed((s) => new Set(s).add(rootId));
      refresh();
    },
    afterTop: () => {
      setFollow(true);
      refresh();
    },
    refresh,
    goto: (postId) => {
      const el = document.getElementById(`post-${postId}`);
      if (!el) return setJump({ from: post, value: postId }); // chưa tải: mở lại câu hỏi với `focus`
      scrolled.current = postId;
      setLit(postId);
      el.scrollIntoView({ block: "center" });
      el.focus({ preventScroll: true });
    },
  };

  if (q.error instanceof ApiError && q.error.code === "NOT_FOUND") {
    return (
      <Page kind="read">
        <PageHeader title="Câu hỏi" back={{ href: "/threads", label: "Tất cả câu hỏi" }} />
        <Panel><ApiErrorNotice error={q.error} title={threadErrorText(q.error, "thread")} onRetry={() => void q.refetch()} /></Panel>
      </Page>
    );
  }

  return (
    <Page kind="read">
      <PageHeader title={th?.title ?? "Câu hỏi"} back={{ href: "/threads", label: "Tất cả câu hỏi" }} />
      <PageState query={q} loading={<Panel><Skeleton lines={5} /></Panel>}>
        {th && (
          <DetailProvider value={ctx}>
            <Panel>
              <PanelSection>
                <div className={r.question} data-part="thread-question">
                  <div className={r.headRow}>
                    <div className={r.headMeta}>
                      <span className={r.who}>{personName(th.author)}</span>
                      {roleLabel(th.author.role) && <span>{roleLabel(th.author.role)}</span>}
                      <span>{formatWhen(th.created_at)}</span>
                      {th.week_no !== null && <span>Tuần {th.week_no}</span>}
                      {th.tags.map((t) => <span key={t}>#{t}</span>)}
                      {th.edited && <span>đã sửa</span>}
                    </div>
                    <PostMenu
                      courseId={courseId}
                      target={{ kind: "thread", id, version: th.version ?? 1 }}
                      mine={th.author.is_me}
                      staff={staff}
                      hidden={th.hidden}
                      archived={archived}
                      pinned={th.pinned}
                      canEdit={canEditThread}
                      replyCount={th.reply_count}
                      onEdit={() => setEditing(true)}
                      onDeleted={() => router.push("/threads")}
                    />
                  </div>
                  {th.hidden && <HiddenNotice hidden={th.hidden} staff={staff} />}
                  {editing ? (
                    <EditForm examLocked={examLocked} courseId={courseId} threadId={id} target={{ kind: "thread", id, version: th.version ?? 1 }} title={th.title} tags={th.tags} weekNo={th.week_no} body={th.body} mentions={th.mentions} canChat={role === "student"} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
                  ) : (
                    <ThreadBody body={th.body} mentions={th.mentions} />
                  )}
                  {staff && th.ai_state === "SKIPPED" && <p className={r.collapsed}>Trợ lý AI chưa trả lời: {SKIP_LABEL[th.ai_skip_reason ?? ""] ?? "không đủ tin cậy"}</p>}
                  {!staff && th.ai_unanswered && <p className={r.collapsed}>Trợ lý AI chưa trả lời câu hỏi này.</p>}
                </div>
              </PanelSection>
              {best && (
                <PanelSection>
                  <div className={r.best} data-part="best-answer">
                    <div className={r.headMeta}>
                      <StatusText tone="green">Câu trả lời hay nhất</StatusText>
                      <span className={r.who}>{best.kind === "AI" ? "Trợ lý AI" : best.author ? personName(best.author) : ""}</span>
                      {best.kind !== "AI" && roleLabel(best.author?.role) && <span>{roleLabel(best.author?.role)}</span>}
                      <span>{formatWhen(best.created_at)}</span>
                    </div>
                    <ThreadBody body={best.body} mentions={best.mentions} plain={best.kind === "AI"} />
                    {best.kind === "AI" && best.citations.length > 0 && <CitationList items={citationItems(best)} />}
                    <div className={r.actions}>
                      <Button variant="text" size="sm" onClick={() => ctx.goto(best.id)}>Xem trong thảo luận</Button>
                    </div>
                  </div>
                </PanelSection>
              )}
              {top.length > 0 && (
                <PanelSection>
                  <ul className={r.posts} data-part="thread-posts">
                    {top.map((b) => <BranchItem key={b.id} b={b} />)}
                  </ul>
                  {q.isFetchNextPageError ? (
                    <InlineNotice tone="danger" compact action={<Button size="sm" onClick={() => void fetchNextPage()}>Thử lại</Button>}>Chưa tải được</InlineNotice>
                  ) : hasNextPage && <Button onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>Tải thêm</Button>}
                </PanelSection>
              )}
              <LostReply />
              <PanelSection><CommentBox /></PanelSection>
              {similar.data && similar.data.length > 0 && (
                <PanelSection title="Câu hỏi tương tự">
                  <ul className={r.similar}>
                    {similar.data.map((s) => <li key={s.id}><Link href={`/threads/${s.id}`}>{s.title}</Link></li>)}
                  </ul>
                </PanelSection>
              )}
            </Panel>
          </DetailProvider>
        )}
      </PageState>
    </Page>
  );
}

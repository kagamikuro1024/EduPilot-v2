"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { threadKey, type Branch, type ThreadPost } from "./threadsApi";
import { branchItems, branchPendingLeft, isAskingMine } from "./threadsText";

const PAGE = 20;

/**
 * Trả lời của một nhánh (SRS §6.3, US-TH-01 AC3): ba bài đầu do máy chủ gửi kèm, phần còn lại tải theo con trỏ từ đoạn đã đọc liên tục, ghép theo ID.
 * `follow`: vừa đăng vào nhánh nên đọc nốt tới hết để bài mới hiện liền mạch. Khoá nằm dưới khoá câu hỏi nên mọi lần làm mới của câu hỏi cũng làm mới phần này;
 * bỏ ẩn / đổi quyền thì `resetQueries` tải lại từ đầu (S15).
 */
export function useBranchReplies(courseId: string, threadId: string, b: Branch, open: boolean, follow: boolean) {
  const qc = useQueryClient();
  const cursor = b.replies_cursor ?? null;
  const q = useInfiniteQuery({
    queryKey: [...threadKey(courseId, threadId), "replies", b.id, cursor],
    refetchOnWindowFocus: false,
    enabled: (open || follow) && cursor !== null,
    initialPageParam: cursor,
    queryFn: async ({ pageParam, signal }) => (await apiClient.get<{ items: ThreadPost[]; next_cursor: string | null }>(`/courses/${courseId}/posts/${b.id}/replies`, { signal, query: { cursor: pageParam, limit: PAGE } })).data,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: (s) => (s.state.data?.pages.some((pg) => pg.items.some((x) => isAskingMine(x, Date.now()))) ? 3000 : false), // câu AI trả lời bài của mình nằm sau ba bài đầu
  });
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = q;
  useEffect(() => {
    if (follow && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [follow, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const err = q.error;
  useEffect(() => {
    // nhánh không còn trả lời nào thấy được, hoặc con trỏ hỏng: tải lại cả câu hỏi từ đầu
    if (err instanceof ApiError && (err.code === "INVALID_CURSOR" || err.status === 404)) void qc.resetQueries({ queryKey: threadKey(courseId, threadId) });
  }, [err, qc, courseId, threadId]);

  const extras = q.data?.pages.flatMap((p) => p.items) ?? [];
  const items = branchItems(b, extras);
  const more = cursor !== null && !(q.isSuccess && !q.hasNextPage);
  return {
    items,
    more,
    /** số trả lời chưa mở (≥ 1 khi `more`) */
    left: Math.max(1, (b.reply_total ?? 0) - items.length),
    pendingLeft: branchPendingLeft(b, extras),
    loading: q.isFetching,
    failed: q.isError,
    loadMore: () => (q.isSuccess ? void q.fetchNextPage() : void q.refetch()),
  };
}

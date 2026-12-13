"use client";

import type { ReactNode } from "react";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { EmptyState, Page, PageHeader, Panel, Skeleton } from "@/shared/ui";
import { useAuth } from "./AuthProvider";
import { ALL_COURSES } from "./cookies";
import { useSession } from "./session";

/** Chế độ mô phỏng: CHỈ khi không có phiên đăng nhập thật. Nơi duy nhất quyết định việc này (P-11-165). */
export function useDemoMode() {
  return useAuth().status !== "authenticated";
}

/**
 * Cổng của mọi màn theo một lớp. Phiên thật không bao giờ dựng `demo`: chưa chọn được một lớp thì nói rõ vì sao, không rơi về dữ liệu mô phỏng.
 * `scripts/ui-antipatterns.sh` (phép 35) chặn `<Demo…>` nằm ngoài thuộc tính `demo`.
 */
export function CourseGate({ title, kind, demo, children }: { title: string; kind: "read" | "work"; demo: ReactNode; children: (courseId: string) => ReactNode }) {
  const demoMode = useDemoMode();
  const { identity, role, realCourseId, realPending, coursesError, reloadCourses } = useSession();
  if (demoMode) return demo;
  if (!identity) return null;
  if (!realPending && realCourseId && realCourseId !== ALL_COURSES && role !== "admin") return children(realCourseId);
  return (
    <Page kind={kind}>
      <PageHeader title={title} />
      {realPending ? (
        <Panel><Skeleton lines={5} label="Đang tải danh sách lớp" /></Panel>
      ) : coursesError ? (
        <ApiErrorNotice error={coursesError} onRetry={reloadCourses} />
      ) : (
        <Panel>
          <EmptyState title={realCourseId === ALL_COURSES ? "Chọn một lớp để xem" : "Chưa có lớp nào"} />
        </Panel>
      )}
    </Page>
  );
}

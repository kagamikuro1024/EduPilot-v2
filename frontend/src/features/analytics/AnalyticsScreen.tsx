"use client";

import dynamic from "next/dynamic";
import { CourseGate } from "@/shared/session/CourseGate";
import { useSession } from "@/shared/session/session";
import { Page, PageHeader } from "@/shared/ui";
import { ExamStats } from "./ExamStats";

const DemoAnalytics = dynamic(() => import("./DemoAnalytics").then((m) => m.DemoAnalytics), { loading: () => null });

export function AnalyticsScreen() {
  const { role } = useSession();
  return (
    <CourseGate title="Số liệu lớp học" kind="read" demo={<DemoAnalytics />}>
      {(id) => (
        <Page kind="read">
          <PageHeader title="Số liệu lớp học" />
          <ExamStats courseId={id} teacher={role === "teacher"} />
        </Page>
      )}
    </CourseGate>
  );
}

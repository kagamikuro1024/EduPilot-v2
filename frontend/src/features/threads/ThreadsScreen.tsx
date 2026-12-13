"use client";

import { CourseGate } from "@/shared/session/CourseGate";
import dynamic from "next/dynamic";
import { Suspense } from "react";

const DemoThreadsScreen = dynamic(() => import("./DemoThreads").then((m) => m.DemoThreadsScreen), { loading: () => null });
// U2 (US-P10-08): tải chunk ngay khi module màn được nạp, song song với làm mới phiên — không đợi tới lúc có phiên mới bắt đầu tải
const loadRealThreads = () => import("./RealThreads").then((m) => m.RealThreads);
if (typeof window !== "undefined") void loadRealThreads();
const RealThreads = dynamic(loadRealThreads, { loading: () => null });

export function ThreadsScreen() {
  return (
    <CourseGate title="Hỏi đáp công khai" kind="work" demo={<DemoThreadsScreen />}>
      {(id) => <Suspense fallback={null}><RealThreads courseId={id} /></Suspense>}
    </CourseGate>
  );
}

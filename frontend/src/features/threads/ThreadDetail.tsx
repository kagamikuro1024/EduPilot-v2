"use client";

import { CourseGate } from "@/shared/session/CourseGate";
import dynamic from "next/dynamic";
import { Suspense } from "react";

const DemoThreadDetail = dynamic(() => import("./DemoThreadDetail").then((m) => m.DemoThreadDetail), { loading: () => null });
const RealThreadDetail = dynamic(() => import("./RealThreadDetail").then((m) => m.RealThreadDetail), { loading: () => null });

export function ThreadDetail({ id }: { id: string }) {
  return (
    <CourseGate title="Hỏi đáp công khai" kind="read" demo={<DemoThreadDetail id={id} />}>
      {(courseId) => <Suspense fallback={null}><RealThreadDetail courseId={courseId} id={id} /></Suspense>}
    </CourseGate>
  );
}

"use client";

import { CourseGate } from "@/shared/session/CourseGate";
import { useSession } from "@/shared/session/session";
import dynamic from "next/dynamic";

const DemoDocuments = dynamic(() => import("./DemoDocuments").then((m) => m.DemoDocuments), { loading: () => null });
const RealDocuments = dynamic(() => import("./RealDocuments").then((m) => m.RealDocuments), { loading: () => null });

export function Documents() {
  const { role } = useSession();
  return (
    <CourseGate title="Tài liệu" kind="work" demo={<DemoDocuments />}>
      {(id) => <RealDocuments key={id} courseId={id} canDelete={role === "teacher"} />}
    </CourseGate>
  );
}

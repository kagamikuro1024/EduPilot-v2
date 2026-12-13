"use client";

import { CourseGate } from "@/shared/session/CourseGate";
import dynamic from "next/dynamic";

const DemoLibraryScreen = dynamic(() => import("./DemoLibrary").then((m) => m.DemoLibraryScreen), { loading: () => null });
const RealLibrary = dynamic(() => import("./RealLibrary").then((m) => m.RealLibrary), { loading: () => null });
const RealLibraryDetail = dynamic(() => import("./RealLibraryDetail").then((m) => m.RealLibraryDetail), { loading: () => null });

export function LibraryScreen() {
  return (
    <CourseGate title="Thư viện" kind="read" demo={<DemoLibraryScreen />}>
      {(id) => <RealLibrary courseId={id} />}
    </CourseGate>
  );
}

export function LibraryDetail({ id }: { id: string }) {
  return (
    <CourseGate title="Thư viện" kind="read" demo={<DemoLibraryScreen />}>
      {(courseId) => <RealLibraryDetail courseId={courseId} id={id} />}
    </CourseGate>
  );
}

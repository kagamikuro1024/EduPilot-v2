"use client";

import { CourseGate } from "@/shared/session/CourseGate";
import { useSession } from "@/shared/session/session";
import dynamic from "next/dynamic";

const DemoCalendar = dynamic(() => import("./DemoCalendar").then((m) => m.DemoCalendar), { loading: () => null });
const RealCalendar = dynamic(() => import("./RealCalendar").then((m) => m.RealCalendar), { loading: () => null });

export function CalendarScreen() {
  const { role } = useSession();
  return (
    <CourseGate title="Lịch" kind="work" demo={<DemoCalendar />}>
      {(id) => <RealCalendar courseId={id} staff={role !== "student"} />}
    </CourseGate>
  );
}

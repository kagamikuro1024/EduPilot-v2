"use client";

import dynamic from "next/dynamic";
import { CourseGate } from "@/shared/session/CourseGate";

// Cả hai bản nạp lười: Next prefetch chunk của mọi route trong thanh bên, nên bản tĩnh làm MỌI route vượt ngân sách JS 250 KB gzip (Lighthouse CI `resource-summary:script`); mỗi lúc chỉ nạp một bản.
const DemoChatScreen = dynamic(() => import("./DemoChat").then((m) => m.DemoChatScreen), { loading: () => null });
const RealChat = dynamic(() => import("./RealChat").then((m) => m.RealChat), { loading: () => null });

export function ChatScreen() {
  return (
    <CourseGate title="Chat riêng" kind="work" demo={<DemoChatScreen />}>
      {(id) => <RealChat courseId={id} />}
    </CourseGate>
  );
}

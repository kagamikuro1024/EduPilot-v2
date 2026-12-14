import type { StudentExam } from "./examApi";

export function examAction(exam: StudentExam) {
  if (exam.my_attempt?.status === "IN_PROGRESS" && (exam.status === "OPEN" || exam.status === "SCHEDULED")) return "Tiếp tục";
  if (exam.status === "PUBLISHED" && exam.my_attempt) return "Xem kết quả";
  if (exam.status === "OPEN" && !exam.my_attempt) return "Bắt đầu làm bài";
  return null;
}

export type ExamWindow = { exam: StudentExam; deadline: number; last: number };

export function examWindow(exam: StudentExam, activeCourse: boolean): ExamWindow | undefined {
  if (!activeCourse) return;
  const action = examAction(exam);
  if (action === "Tiếp tục" && exam.my_attempt) {
    const deadline = Date.parse(exam.my_attempt.deadline_at);
    return { exam, deadline, last: deadline - 1 };
  }
  if (action === "Bắt đầu làm bài" && exam.closes_at && exam.duration_minutes !== null) {
    const deadline = Date.parse(exam.closes_at);
    // StartAttempt: now + 60s phải trước giờ đóng, không được bằng.
    return { exam, deadline, last: deadline - 60_001 };
  }
}

/** Các cửa sổ đi theo thứ tự hiển thị, kể cả khi có nhiều lớp. */
export function primaryExam(windows: readonly ExamWindow[], now: number) {
  let primary: StudentExam | undefined;
  let nearest = Infinity;
  for (const { exam, deadline, last } of windows) {
    if (last >= now && deadline < nearest) {
      primary = exam;
      nearest = deadline;
    }
  }
  return primary;
}

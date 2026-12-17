import { expect, test } from "@playwright/test";
import { docBusy, docStatusText, docStatusTone } from "../src/features/documents/docStatus";
import { isGradingWaiting, reviewStateText, reviewTone } from "../src/features/grading/gradingStatus";

// FEAT-thread-discussion SRS-DOT-0 §3.7 — nhãn trung tính «Dời sang mai» khi việc bị hoãn do trần AI hằng ngày; chỉ Staff nhận cờ `deferred`.
const res = (o: Record<string, unknown>) => ({ id: "r1", status: "DRAFT", run_state: "QUEUED", flags: [], needs_review: false, version: 1, ...o }) as Parameters<typeof reviewStateText>[0];

test("tài liệu: cờ deferred đổi «Đang xử lý» thành «Dời sang mai», tông trung tính, không còn tính là đang bận", () => {
  expect(docStatusText({ status: "QUEUED", deferred: true })).toBe("Dời sang mai");
  expect(docStatusTone({ status: "QUEUED", deferred: true })).toBe("neutral");
  expect(docBusy({ status: "QUEUED", deferred: true })).toBe(false);
  // không cờ (sinh viên, hoặc việc đang chạy thật): như cũ
  expect(docStatusText({ status: "QUEUED" })).toBe("Đang xử lý");
  expect(docStatusText({ status: "PROCESSING" })).toBe("Đang xử lý");
  expect(docStatusTone({ status: "PROCESSING" })).toBe("amber");
  expect(docBusy({ status: "PROCESSING" })).toBe(true);
  expect(docBusy({ status: "QUEUED" })).toBe(true);
});

test("tài liệu: deferred chỉ có nghĩa khi còn chờ — READY, FAILED giữ nhãn riêng", () => {
  expect(docStatusText({ status: "FAILED", deferred: true })).toBe("Lỗi");
  expect(docStatusText({ status: "READY", deferred: true })).toBe("Sẵn sàng");
});

test("chấm bài: QUEUED + deferred là «Dời sang mai», trung tính, không phải «Đang chấm»", () => {
  expect(reviewStateText(res({ deferred: true }))).toBe("Dời sang mai");
  expect(reviewTone("Dời sang mai")).toBe("neutral");
  expect(isGradingWaiting(res({ deferred: true }))).toBe(false);
  expect(reviewStateText(res({}))).toBe("Đang chấm");
  expect(reviewStateText(res({ run_state: "RUNNING" }))).toBe("Đang chấm");
  expect(isGradingWaiting(res({}))).toBe(true);
  expect(isGradingWaiting(res({ run_state: "RUNNING" }))).toBe(true);
  expect(isGradingWaiting(res({ run_state: "DONE" }))).toBe(false);
  expect(isGradingWaiting(null)).toBe(false);
});

test("chấm bài: các nhánh khác không đổi", () => {
  expect(reviewStateText(null)).toBe("Chưa chấm");
  expect(reviewStateText(res({ run_state: "FAILED" }))).toBe("Chấm lỗi");
  expect(reviewStateText(res({ run_state: "DONE" }))).toBe("Chưa duyệt");
  expect(reviewStateText(res({ run_state: "DONE", status: "REVIEWED" }))).toBe("Đã duyệt");
  expect(reviewStateText(res({ run_state: "DONE", status: "PUBLISHED" }))).toBe("Đã công bố");
  expect(reviewTone("Đang chấm")).toBe("neutral");
  expect(reviewTone("Chấm lỗi")).toBe("red");
  expect(reviewTone("Đã duyệt")).toBe("blue");
  expect(reviewTone("Chưa duyệt")).toBe("amber");
});

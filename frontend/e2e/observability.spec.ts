import { expect, test, type Page } from "@playwright/test";
import { acquireFakeApi, releaseFakeApi } from "./support/fake-api-lock";
import { err, getLog, reset, script } from "./support/llm-fixtures";
import { asJwt } from "./support/session";

// US-P10-01..03: /observability THẬT — ADMIN thấy toàn hệ thống + bảng yêu cầu (không cột nội dung), mở nội dung đã che cần lý do (một dòng nhật ký mỗi lần mở);
// TEACHER / TA chỉ thấy tổng hợp 7 ngày của lớp mình. Máy chủ giả theo hợp đồng thật.
const SUM = "GET /api/v1/admin/observability/summary";
const REQS = "GET /api/v1/admin/observability/requests";
const OPEN = "POST /api/v1/admin/observability/requests/00000000-0000-7000-8000-0000000b0001/open";
const COURSE = "00000000-0000-7000-8000-00000000c001";
test.describe.configure({ mode: "serial" });
test.beforeAll(acquireFakeApi);
test.afterAll(releaseFakeApi);
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng; máy chủ giả dùng chung");
});

const day = (d: string, over: Record<string, unknown> = {}) => ({ day: d, requests: 120, p95_ms: 2400, errors: 3, escalations: 2, pii_masked: 14, cost: "5200.5", ...over });
const summary = () => ({
  window: "24h",
  totals: { requests: 480, p50_ms: 900, p95_ms: 3100, errors: 12, error_rate: 0.025, fallbacks: 20, fallback_rate: 0.0417, cost: "21040.2", pii_masked: 60, window_seconds: 86400 },
  grading: { jobs_total: { QUEUED: 3, RUNNING: 2, DONE: 40, FAILED: 4 }, queue_depth: 3, dead_total: 4, duration_p50_s: 12, duration_p95_s: 95 },
  days: [day("2026-10-29"), day("2026-10-28", { requests: 95, errors: 0 })],
  tasks: [{ task: "CHAT", requests: 300, cost: "9000", tokens_in: 120000, tokens_out: 20000 }, { task: "GRADING", requests: 40, cost: "11000", tokens_in: 90000, tokens_out: 10000 }],
});
const reqRow = (n: number, over: Record<string, unknown> = {}) => ({
  id: `00000000-0000-7000-8000-0000000b000${n}`, at: "2026-10-29T02:10:00Z", task: "CHAT", lane: "INTERACTIVE", provider: "gemini", model: "gemini-flash", latency_ms: 1800, status: "ok", error_kind: null,
  degraded: false, fallback_index: 0, pii_masked_count: 2, course_id: COURSE, course_code: "761987", ...over,
});
const detail = () => ({ id: reqRow(1).id, at: "2026-10-29T02:10:00Z", task: "CHAT", provider: "gemini", model: "gemini-flash", status: "ok", trace_id: "t".repeat(32), trace_url: null, masked_prompt: "Cho em hỏi về [SV_1] vắng mấy buổi?", tools: ["get_my_attendance"], confidence: "0.910" });

async function openAdmin(page: Page, extra: Record<string, unknown[]> = {}) {
  await reset(page);
  await script(page, {
    [SUM]: [{ body: summary() }],
    [REQS]: [{ body: { items: [reqRow(1), reqRow(2, { status: "error", error_kind: "NETWORK", task: "GRADING", course_id: null, course_code: null, pii_masked_count: 0 })], next_cursor: null } }],
    "GET /api/v1/admin/observability/failed-mail": [{ body: { items: [], next_cursor: null } }],
    "GET /api/v1/admin/observability/decision": [{ body: { gates: [] } }],
    ...extra,
  } as never);
  await asJwt(page, "ADMIN", { email: "admin@ptit.edu.vn" });
  await page.goto("/observability");
}

test("ADMIN: dải 24 giờ, bảng 7 ngày, chi phí theo tác vụ, bảng yêu cầu KHÔNG có cột nội dung", async ({ page }) => {
  await openAdmin(page);
  const today = page.locator("[data-part=obs-today]");
  await expect(today.locator("dt")).toHaveText(["Yêu cầu", "Phản hồi (95 %)", "Lỗi", "Dự phòng", "Chi phí"]);
  await expect(today.locator("dd")).toHaveText(["480", "3,1 s", "2,5%", "4,2%", "21.040 đ"]);
  const grading = page.locator("[data-part=obs-grading]");
  await expect(grading.locator("dt")).toHaveText(["Chấm bài đang chờ", "Chấm bài đang chạy", "Lỗi hết lượt thử", "Chấm một bài (95 %)"]);
  await expect(grading.locator("dd")).toHaveText(["3", "2", "4", "95 s"]); // US-P7-07 AC10 (DEF-R9S-06)
  await expect(page.getByRole("table", { name: "Số liệu theo ngày" }).locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("table", { name: "Chi phí 7 ngày theo tác vụ" })).toContainText("Chấm bài");
  const t = page.getByRole("table", { name: /Yêu cầu gửi tới model/ });
  await expect(t.locator("tbody tr")).toHaveCount(2);
  await expect(t).toContainText("Lớp 761987");
  await expect(t).toContainText("Ngoài lớp");
  await expect(t.locator("thead")).not.toContainText(/nội dung|prompt/i);
  expect(await page.content()).not.toContain("[SV_1]"); // chưa mở thì nội dung không có trong trang
});

test("mở nội dung: cần lý do ≥ 10 ký tự, POST mang lý do, hiện nội dung đã che + công cụ; mỗi lần mở một POST", async ({ page }) => {
  await openAdmin(page, { [OPEN]: [{ body: detail() }] });
  await page.getByRole("table", { name: /Yêu cầu gửi tới model/ }).locator("tbody tr").first().click();
  const open = page.getByRole("button", { name: "Xem chi tiết" });
  await expect(open).toBeDisabled();
  await page.getByLabel("Lý do").fill("ngắn");
  await expect(open).toBeDisabled();
  await page.getByLabel("Lý do").fill("Giảng viên khiếu nại câu trả lời sai");
  await open.click();
  await expect(page.getByText("Cho em hỏi về [SV_1] vắng mấy buổi?")).toBeVisible();
  await expect(page.getByText("get_my_attendance")).toBeVisible();
  const posts = (await getLog(page, "/api/v1/admin/observability/requests/00000000-0000-7000-8000-0000000b0001/open")).filter((e) => e.method === "POST");
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0].body)).toEqual({ reason: "Giảng viên khiếu nại câu trả lời sai" });
});

test("mã theo dõi: không có JAEGER (trace_url null) → hiện mã + nút sao chép, không liên kết rỗng (TC-02-13)", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openAdmin(page, { [OPEN]: [{ body: detail() }] });
  await page.getByRole("table", { name: /Yêu cầu gửi tới model/ }).locator("tbody tr").first().click();
  await page.getByLabel("Lý do").fill("Giảng viên khiếu nại câu trả lời sai");
  await page.getByRole("button", { name: "Xem chi tiết" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("t".repeat(32))).toBeVisible();
  await expect(drawer.locator('a[href*="undefined"], a[href=""]')).toHaveCount(0);
  await drawer.getByRole("button", { name: "Sao chép mã theo dõi" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("t".repeat(32));
  await expect(drawer.getByRole("button", { name: "Đã sao chép" })).toBeVisible();
});

test("nội dung hết hạn lưu (410 PAYLOAD_EXPIRED) → một dòng, không lỗi chung", async ({ page }) => {
  await openAdmin(page, { [OPEN]: [err(410, "PAYLOAD_EXPIRED")] });
  await page.getByRole("table", { name: /Yêu cầu gửi tới model/ }).locator("tbody tr").first().click();
  await page.getByLabel("Lý do").fill("Giảng viên khiếu nại câu trả lời sai");
  await page.getByRole("button", { name: "Xem chi tiết" }).click();
  await expect(page.getByText("Nội dung đã hết hạn lưu.")).toBeVisible();
});

test("lọc «Yêu cầu» chỉ gọi danh sách, không đổi số hay gọi lại tổng quan", async ({ page }) => {
  await openAdmin(page);
  const requests = page.locator("section").filter({ has: page.getByRole("heading", { name: "Yêu cầu", exact: true }) });
  const toolbar = requests.locator("[data-ep-toolbar]");
  const numbers = page.locator('[data-part="obs-today"] dd, [data-part="obs-grading"] dd');
  await expect(numbers).toHaveCount(9);
  const original = await numbers.allTextContents();
  const reads = () => getLog(page, "/api/v1/admin/observability/requests");
  await toolbar.getByRole("radio", { name: "Có vấn đề" }).click();
  await expect.poll(async () => (await reads()).some((e) => e.search.includes("filter=problem"))).toBe(true);
  await toolbar.getByRole("radio", { name: "1 giờ" }).click();
  await expect.poll(async () => (await reads()).length).toBe(3);
  expect(new URLSearchParams((await reads()).at(-1)?.search).get("from")).not.toBe(new URLSearchParams((await reads())[0].search).get("from"));
  await toolbar.getByLabel("Tác vụ").selectOption("GRADING");
  await expect.poll(async () => (await reads()).at(-1)?.search).toContain("task=GRADING");
  await expect(numbers).toHaveText(original);
  expect((await getLog(page, "/api/v1/admin/observability/summary")).filter((r) => r.method === "GET")).toHaveLength(1);
});

const noActivity = () => ({
  window: "24h",
  totals: { requests: 0, p50_ms: 0, p95_ms: 0, errors: 0, error_rate: 0, fallbacks: 0, fallback_rate: 0, cost: "0", pii_masked: 0, window_seconds: 86400 },
  grading: { jobs_total: { QUEUED: 0, RUNNING: 0, DONE: 0, FAILED: 0 }, queue_depth: 0, dead_total: 0, duration_p50_s: 0, duration_p95_s: 0 },
  days: [],
  tasks: [],
});

test("S12-4: không lượt gọi nhưng từng tín hiệu chấm vẫn mở khối 24 giờ", async ({ page }) => {
  const zero = noActivity();
  for (const { change, values } of [
    { change: { queue_depth: 3 }, values: ["3", "0", "0", "0 ms"] },
    { change: { jobs_total: { ...zero.grading.jobs_total, RUNNING: 2 } }, values: ["0", "2", "0", "0 ms"] },
    { change: { dead_total: 4 }, values: ["0", "0", "4", "0 ms"] },
    { change: { duration_p95_s: 95 }, values: ["0", "0", "0", "95 s"] },
  ]) {
    await openAdmin(page, { [SUM]: [{ body: { ...zero, grading: { ...zero.grading, ...change } } }] });
    await expect(page.locator("[data-part=obs-grading] dd")).toHaveText(values);
    await expect(page.getByText("Chưa có số liệu trong 7 ngày qua")).toBeVisible();
  }
});

test("S12-4: tổng quan rỗng vẫn hiện dữ liệu Quyết định nhanh và Yêu cầu", async ({ page }) => {
  await openAdmin(page, {
    [SUM]: [{ body: noActivity() }],
    "GET /api/v1/admin/observability/decision": [{ body: { gates: [
      { gate: "CHAT_ROUTING", state: "on", courses_enabled: 2, courses_total: 12, calls: 23, fast_pct: 80, fallback_pct: 20, fail_closed_pct: 0, p50_ms: 140, p95_ms: 220, error_pct: 0, cost_vnd: "10" },
    ] } }],
  });
  await expect(page.getByText("Chưa có hoạt động trong 24 giờ qua")).toBeVisible();
  await expect(page.getByText("Chưa có số liệu trong 7 ngày qua")).toBeVisible();
  await expect(page.getByRole("table", { name: "Quyết định nhanh theo cổng" })).toContainText("23");
  await expect(page.getByRole("table", { name: /Yêu cầu gửi tới model/ }).locator("tbody tr")).toHaveCount(2);
});

test("S12-4: Yêu cầu chỉ có một Tải thêm; lỗi trang sau giữ hàng và thử lại đúng con trỏ", async ({ page }) => {
  await openAdmin(page, {
    [REQS]: [
      { body: { items: [reqRow(1)], next_cursor: "next" } },
      err(500, "INTERNAL"),
      { body: { items: [reqRow(2)], next_cursor: null } },
    ],
  });
  const requests = page.locator("section").filter({ has: page.getByRole("heading", { name: "Yêu cầu", exact: true }) });
  const more = requests.getByRole("button", { name: "Tải thêm", exact: true });
  const rows = requests.getByRole("table", { name: /Yêu cầu gửi tới model/ }).locator("tbody tr");
  await expect(more).toHaveCount(1);
  await more.click();
  await expect(requests.getByText("Chưa tải được", { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(1);
  await requests.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(more).toHaveCount(0);
  const cursors = (await getLog(page, "/api/v1/admin/observability/requests")).filter((r) => r.method === "GET").map((r) => new URLSearchParams(r.search).get("cursor"));
  expect(cursors).toEqual([null, "next", "next"]);
});

test("lỗi API tổng hợp → một dòng + Thử lại, không spinner riêng", async ({ page }) => {
  await openAdmin(page, { [SUM]: [err(503, "SERVICE_UNAVAILABLE")] });
  await expect(page.getByRole("button", { name: "Thử lại" }).first()).toBeVisible({ timeout: 20_000 });
});

test("TEACHER: chỉ tổng hợp 7 ngày của lớp mình, không bảng yêu cầu, không gọi API admin", async ({ page }) => {
  await reset(page);
  await script(page, {
    "GET /api/v1/me/courses": [{ body: { items: [{ course: { id: COURSE, class_code: "761987", subject_code: "INT1006", name: "An ninh mạng", semester: "2026-2027-HK1", status: "ACTIVE" }, role_in_course: "TEACHER", enrollment_status: "ACTIVE" }], next_cursor: null } }],
    [`GET /api/v1/courses/${COURSE}/observability/summary`]: [{ body: { course_id: COURSE, window: "7d", requests: 210, error_rate: 0.01, escalations: 4, pii_masked: 30, helpful: 20, not_helpful: 3, thread_correct: 9, thread_reject: 1, graded_changed: 2, graded_total: 8, change_rate: 0.25, mean_abs_deviation: "0.60", days: [] } }],
  } as never);
  await asJwt(page, "TEACHER", { email: "gv@ptit.edu.vn" });
  await page.goto("/observability");
  await expect(page.getByText("7 ngày qua")).toBeVisible();
  await expect(page.getByText("210")).toBeVisible();
  await expect(page.getByText("2 / 8 (25%)")).toBeVisible();
  await expect(page.getByRole("table", { name: /Yêu cầu gửi tới model/ })).toHaveCount(0);
  expect((await getLog(page, "/api/v1/admin/observability")).length).toBe(0);
});

// DEF-R10.7-01 (khung §23): ADMIN — mọi mục cách nhau 48 px; GV — meta không lặp lớp đang chọn, lớp chưa có yêu cầu dùng EmptyState.
test("ADMIN: các mục kề nhau cách đều 48 px (mục → mục), số «24 giờ qua» và bảng «7 ngày qua» là hai mục riêng (DEF-R10.7-01, P-11-128)", async ({ page }) => {
  await openAdmin(page);
  await expect(page.getByRole("heading", { name: "Yêu cầu", level: 2 })).toBeVisible();
  await expect(page.locator("[data-part=obs-today]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "24 giờ qua", level: 2 })).toBeVisible();
  await expect(page.locator("[data-ep-header-meta]")).toHaveCount(0); // «Toàn hệ thống» lặp bộ chọn lớp ở topbar
  const gaps = await page.locator("main [data-ep-section]").evaluateAll((els) => els.slice(1).map((e, i) => Math.round(e.getBoundingClientRect().top - els[i].getBoundingClientRect().bottom)));
  expect(gaps.length).toBeGreaterThanOrEqual(3);
  expect(gaps).toEqual(gaps.map(() => 48));
  const week = page.locator("section").filter({ has: page.getByRole("heading", { name: "7 ngày qua", exact: true }) });
  await expect(week.locator("[data-ep-panel]")).toHaveCount(1);
  const parts = week.locator("[data-ep-panel-section]");
  await expect(parts).toHaveCount(2);
  await expect(parts.nth(0).getByRole("table", { name: "Số liệu theo ngày" })).toBeVisible();
  await expect(parts.nth(1).getByRole("table", { name: "Chi phí 7 ngày theo tác vụ" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thư chưa gửi được" })).toHaveCount(0);
});

async function openTeacher(page: Page, summaryBody: Record<string, unknown>) {
  await reset(page);
  await script(page, {
    "GET /api/v1/me/courses": [{ body: { items: [{ course: { id: COURSE, class_code: "761987", subject_code: "INT1006", name: "An ninh mạng", semester: "2026-2027-HK1", status: "ACTIVE" }, role_in_course: "TEACHER", enrollment_status: "ACTIVE" }], next_cursor: null } }],
    [`GET /api/v1/courses/${COURSE}/observability/summary`]: [{ body: { course_id: COURSE, window: "7d", ...summaryBody } }],
  } as never);
  await asJwt(page, "TEACHER", { email: "gv@ptit.edu.vn" });
  await page.goto("/observability");
}
const ZERO = { requests: 0, error_rate: 0, escalations: 0, pii_masked: 0, helpful: 0, not_helpful: 0, thread_correct: 0, thread_reject: 0, graded_changed: 0, graded_total: 0, change_rate: 0, mean_abs_deviation: "0", days: [] };

test("TEACHER: meta đầu trang không lặp lớp đang chọn; lớp chưa có yêu cầu AI → EmptyState (DEF-R10.7-01)", async ({ page }) => {
  await openTeacher(page, ZERO);
  await expect(page.getByRole("heading", { name: "Quan sát AI", level: 1 })).toBeVisible();
  await expect(page.locator("main [data-ep-empty]")).toHaveCount(1);
  await expect(page.locator("main [data-ep-empty]")).toContainText("Chưa có yêu cầu AI nào");
  await expect(page.locator("[data-ep-header-meta]")).toHaveCount(0); // bộ chọn lớp ở topbar đã nêu lớp; đầu trang không lặp lại
});

// QC VPS: tiêu đề «Thư chưa gửi được» không kèm dòng chú lặp chữ «Thư chưa gửi được, mới nhất trước»
test("ADMIN: mục «Thư chưa gửi được» không lặp chữ tiêu đề trong dòng chú", async ({ page }) => {
  await openAdmin(page, { "GET /api/v1/admin/observability/failed-mail": [{ body: { items: [{ id: "00000000-0000-7000-8000-0000000000f1", template: "verify_email", to_masked: "n***@example.com", attempts: 3, last_error: "SMTP", updated_at: "2026-10-29T02:00:00Z" }], next_cursor: null } }] });
  await expect(page.getByRole("heading", { name: "Thư chưa gửi được", level: 2 })).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text.match(/Thư chưa gửi được/g)?.length ?? 0).toBe(1);
});

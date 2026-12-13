import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./support/env";
import { asJwt } from "./support/session";
import { view as threadView } from "./support/thread-fixtures";

const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
const json = (body: unknown) => ({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const KC = { id: "11111111-1111-7111-8111-111111111106", class_code: "KC106", subject_code: "KC", name: "Kiểm chứng 10.6", semester: "2026-2027-HK1", status: "ACTIVE" };
const MOCKED = { id: "22222222-2222-7222-8222-222222222987", class_code: "761987", subject_code: "INT1006", name: "An ninh mạng", semester: "2026-2027-HK1", status: "ACTIVE" };

// Chữ chỉ có trong dữ liệu mô phỏng của sáu màn.
const MOCK_TEXT = ["TS. Lê Thu Hà", "Mật mã đối xứng", "Hàm băm và chữ ký số", "Modern Network Security Threats", "Quy chế đào tạo của trường", "scan-khong-co-chu.pdf", "Cách chọn độ dài khoá RSA"];

async function open(page: Page, courses: (typeof KC)[], path: string, role: "TEACHER" | "STUDENT" = "TEACHER") {
  await asJwt(page, role);
  await page.route("**/api/v1/me/courses**", (r) => r.fulfill(json({ items: courses.map((course) => ({ course, role_in_course: role, enrollment_status: "ACTIVE" })), next_cursor: null })));
  await page.route("**/api/v1/me/today**", (r) => r.fulfill(json({ count: 0, actions: [] })));
  await page.route("**/api/v1/notifications**", (r) => r.fulfill(json({ items: [], next_cursor: null, unread_count: 0 })));
  await page.goto(path);
}

// P-11-165: phiên đăng nhập thật không bao giờ thấy dữ liệu mô phỏng, kể cả lớp trùng mã với lớp mô phỏng (761987, 761988).
for (const [name, cs] of [["ngoài mô phỏng", [KC, MOCKED]], ["761987", [MOCKED]]] as const)
  test(`analytics: lớp ${name} mở thẳng «Điểm thi», không tab «Hoạt động», không số mô phỏng`, async ({ page }) => {
    await page.route("**/api/v1/courses/*/analytics/exams/**", (r) => r.fulfill(json({ items: [], next_cursor: null, scope: "exam", exams: [], submissions: 0, pass_rate: null, mean: null, median: null, distribution: null })));
    await open(page, [...cs], "/analytics");
    await expect(page.getByRole("heading", { name: "Số liệu lớp học", level: 1 })).toBeVisible();
    await expect(page.getByText("Chưa có bài thi công bố")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Hoạt động" })).toHaveCount(0);
    await expect(page.getByText(/câu hỏi trong \d+ ngày|Bảo vệ thông tin cá nhân|Chi phí/)).toHaveCount(0);
    await expect(page.locator("[data-ep-header-meta]")).toHaveCount(0);
  });

const STAFF_ROUTES = [
  ["/threads", "Hỏi đáp công khai", "threads"],
  ["/threads/th-1", "Hỏi đáp công khai", "threads/th-1", threadView()],
  ["/documents", "Tài liệu", "documents"],
  ["/calendar", "Lịch", "calendar"],
  ["/analytics", "Số liệu lớp học", "analytics/exams/overview", { items: [], exams: [], submissions: 0, pass_rate: null, mean: null, median: null, distribution: null }],
] as const;
const STUDENT_ROUTES = [
  ["/threads", "Hỏi đáp công khai", "threads"],
  ["/calendar", "Lịch", "calendar"],
  ["/chat", "Chat riêng", "chat/sessions"],
  ["/library", "Thư viện", "library"],
  ["/assignments", "Bài tập", "assignments"],
] as const;

/** Không chữ nào của dữ liệu mô phỏng trên trang. */
async function noMock(page: Page, route: string) {
  await expect(page.getByText("Bản mô phỏng · dữ liệu giả"), route).toHaveCount(0);
  const text = await page.locator("body").innerText();
  for (const mock of ["INT1006", "761987", "761988", "Sinh viên mô phỏng", ...MOCK_TEXT]) expect(text, `${route}: «${mock}»`).not.toContain(mock);
}

test("«Tất cả lớp của tôi»: mọi màn theo lớp báo chọn lớp, không dữ liệu mô phỏng", async ({ page }) => {
  const A = { ...KC, name: "Lớp A thật" }, B = { ...KC, id: "33333333-3333-7333-8333-333333333106", class_code: "KC107", name: "Lớp B thật" };
  await page.addInitScript(() => localStorage.setItem("ep:ui:course", "all"));
  for (const [route, title] of STAFF_ROUTES) {
    await open(page, [A, B], route);
    await expect(page.getByRole("heading", { name: title, level: 1 }), route).toBeVisible();
    await expect(page.getByText("Chọn một lớp để xem"), route).toBeVisible();
    await noMock(page, route);
  }
});

test("chưa có lớp nào: giảng viên thấy «Chưa có lớp nào», thanh trên không mượn lớp mô phỏng", async ({ page }) => {
  for (const [route, title] of STAFF_ROUTES) {
    await open(page, [], route);
    await expect(page.getByRole("heading", { name: title, level: 1 }), route).toBeVisible();
    await expect(page.getByText("Chưa có lớp nào"), route).toBeVisible();
    await noMock(page, route);
  }
});

test("Bài tập của sinh viên chưa vào lớp vẫn dẫn tới Tham gia lớp bằng mã", async ({ page }) => {
  const assignmentRequests: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", (r) => {
    assignmentRequests.push(r.request().url());
    return r.fulfill(json({ items: [], next_cursor: null }));
  });
  await open(page, [], "/assignments", "STUDENT");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Bạn chưa vào lớp nào", level: 1 })).toBeVisible();
  await expect(main.getByRole("link", { name: "Tham gia lớp bằng mã" })).toHaveAttribute("href", "/join");
  expect(assignmentRequests).toEqual([]);
});

for (const [role, routes] of [["TEACHER", STAFF_ROUTES], ["STUDENT", STUDENT_ROUTES]] as const) {
  for (const [route, title, endpoint, response] of routes) {
    test(`${route} (${role}): chờ lớp, thử lại 503 rồi gọi API đúng lớp`, async ({ page }, info) => {
      await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
      let down = true;
      const first = Promise.withResolvers<void>();
      const started = Promise.withResolvers<void>();
      await asJwt(page, role);
      await page.route("**/api/v1/me/courses**", async (r) => {
        started.resolve();
        await first.promise;
        return down
          ? r.fulfill({ ...json({ code: "NOT_READY", message: "m", trace_id: "a".repeat(32) }), status: 503 })
          : r.fulfill(json({ items: [{ course: KC, role_in_course: role, enrollment_status: "ACTIVE" }], next_cursor: null }));
      });
      await page.route("**/api/v1/notifications**", (r) => r.fulfill(json({ items: [], next_cursor: null, unread_count: 0 })));
      const calls: Array<string | null> = [];
      await page.route((u) => u.pathname.startsWith("/api/v1/") && u.pathname.endsWith(`/${endpoint}`), (r) => {
        const u = new URL(r.request().url());
        const course = endpoint === "chat/sessions" ? u.searchParams.get("course_id") : u.pathname.split("/")[4];
        calls.push(course);
        return r.fulfill(course === KC.id ? json(response ?? { items: [], next_cursor: null }) : { ...json({ code: "NOT_FOUND" }), status: 404 });
      });
      await page.goto(route);
      await started.promise;
      const main = page.getByRole("main");
      const titleHeading = main.getByRole("heading", { name: title, level: 1 });
      const empty = main.getByText(/^(Bạn chưa vào lớp nào|Chưa có lớp nào|Chọn một lớp để xem)$/);
      try {
        await expect(titleHeading).toBeVisible();
        await expect(main.getByRole("group", { name: "Đang tải danh sách lớp" })).toBeVisible();
        await expect(empty).toHaveCount(0);
        expect(calls).toEqual([]);
      } finally {
        first.resolve();
      }
      await expect(main.getByRole("button", { name: "Thử lại" })).toBeVisible({ timeout: 20_000 });
      await expect(titleHeading).toBeVisible();
      await expect(page.getByRole("button", { name: "Chọn lớp", exact: true })).toBeVisible();
      await expect(empty).toHaveCount(0);
      await noMock(page, route);
      expect(calls).toEqual([]);
      down = false;
      await main.getByRole("button", { name: "Thử lại" }).click();
      await expect(page.getByRole("button", { name: /^Chọn lớp, đang xem KC106/ })).toBeVisible();
      await expect.poll(() => calls).not.toHaveLength(0);
      expect(new Set(calls)).toEqual(new Set([KC.id]));
      if (endpoint === "assignments") await expect(main.getByText("Chưa có bài tập", { exact: true })).toBeVisible();
    });
  }
}

test("quản trị: thanh trên chỉ ghi «Toàn hệ thống»", async ({ page }) => {
  await asJwt(page, "ADMIN");
  await page.goto("/settings");
  await expect(page.getByText("Toàn hệ thống", { exact: true })).toBeVisible();
  await expect(page.getByText("INT1006")).toHaveCount(0);
});

test("observability: màn thật theo lớp đang chọn, không còn số mô phỏng", async ({ page }) => {
  // P10-01: màn là THẬT (số liệu của chính lớp qua API), nên tiêu đề phụ nêu đúng lớp đang chọn; số mô phỏng cũ «1.962» không được xuất hiện.
  await open(page, [KC, MOCKED], "/observability");
  await expect(page.getByRole("heading", { name: "Quan sát AI", level: 1 })).toBeVisible();
  await expect(page.getByText("1.962")).toHaveCount(0);
});

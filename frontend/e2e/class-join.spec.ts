import { expect, test, type Page, type Route } from "@playwright/test";
import { settleGoto } from "./support/hydrate";
import { loadAudit, runAudit } from "./support/audit";
import { BASE_URL } from "./support/env";
import { asJwt, sessionBody, type JwtRole } from "./support/session";

type Json = Record<string, unknown>;

// US-P2-07 — bộ chọn lớp từ `GET /me/courses`, màn "Bạn chưa vào lớp nào", ánh xạ lớp mô phỏng. Gateway giả bằng page.route (phần @real chạy ở bản compose có seed).

test.beforeEach(({ page }) => settleGoto(page));

const C1 = "00000000-0000-7000-8000-00000000c001";
const C2 = "00000000-0000-7000-8000-00000000c002";
const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };

const item = (id: string, code: string, role: "TEACHER" | "TA" | "STUDENT", status: "ACTIVE" | "PENDING" = "ACTIVE", courseStatus: "ACTIVE" | "ARCHIVED" = "ACTIVE") => ({
  course: { id, class_code: code, subject_code: "INT1006", name: "An ninh mạng", semester: "2026-2027-HK1", status: courseStatus },
  role_in_course: role,
  enrollment_status: status,
});

/** Phiên thật của `role` + `GET /me/courses` trả đúng `items`; trả danh sách URL `/api/v1/courses/…` đã bị gọi (AC12: phải rỗng). */
async function login(page: Page, role: JwtRole, items: unknown[]) {
  await asJwt(page, role);
  const courseCalls: string[] = [];
  await page.route("**/api/v1/me/courses**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ items, next_cursor: null }) }));
  await page.route("**/api/v1/courses/**", (route) => {
    courseCalls.push(route.request().url());
    return route.fulfill({ status: 403, contentType: "application/json", headers: cors, body: "{}" });
  });
  return courseCalls;
}

const picker = (page: Page) => page.getByRole("button", { name: /^Chọn lớp, đang xem/ });

async function options(page: Page) {
  await picker(page).click();
  const panel = page.getByRole("dialog", { name: "Chọn lớp" });
  await expect(panel).toBeVisible();
  return panel;
}

test("course picker: giảng viên 2 lớp thấy cả hai, 'Tất cả lớp của tôi' và 'Quản lý lớp này'", async ({ page }) => {
  await login(page, "TEACHER", [item(C1, "761987", "TEACHER"), item(C2, "761988", "TEACHER")]);
  await page.goto("/");
  await expect(picker(page)).toContainText("761987");
  const panel = await options(page);
  await expect(panel.getByRole("menuitem", { name: /761987 · An ninh mạng/ })).toBeVisible();
  await expect(panel.getByRole("menuitem", { name: /761988 · An ninh mạng/ })).toBeVisible();
  await expect(panel.getByRole("menuitem", { name: "Tất cả lớp của tôi" })).toBeVisible();
  await panel.getByRole("menuitem", { name: "Quản lý lớp này" }).click();
  await expect(page).toHaveURL(/\/class\/members$/);
});

test("course picker: sinh viên thấy lớp ACTIVE của mình, lớp PENDING không chọn được, không có 'Tất cả lớp'", async ({ page }) => {
  await login(page, "STUDENT", [item(C1, "761987", "STUDENT"), item(C2, "761988", "STUDENT")]);
  await page.goto("/");
  const both = await options(page);
  await expect(both.getByRole("menuitem", { name: /761987 · An ninh mạng/ })).toBeVisible();
  await expect(both.getByRole("menuitem", { name: /761988 · An ninh mạng/ })).toBeVisible();
  await expect(both.getByRole("menuitem", { name: "Tất cả lớp của tôi" })).toHaveCount(0);
  await expect(both.getByRole("menuitem", { name: "Quản lý lớp này" })).toHaveCount(0);
  await expect(both.getByRole("menuitem", { name: "Tham gia lớp bằng mã" })).toBeVisible();
});

test("course picker: sinh viên 1 lớp ACTIVE + 1 PENDING chỉ thấy lớp ACTIVE", async ({ page }) => {
  await login(page, "STUDENT", [item(C1, "761987", "STUDENT"), item(C2, "761988", "STUDENT", "PENDING")]);
  await page.goto("/");
  const panel = await options(page);
  await expect(panel.getByRole("menuitem", { name: /761987/ })).toBeVisible();
  await expect(panel.getByRole("menuitem", { name: /761988/ })).toHaveCount(0);
});

test("course picker: ?course= của lớp không thuộc người này bị bỏ, về lớp đầu", async ({ page }) => {
  await login(page, "STUDENT", [item(C1, "761987", "STUDENT")]);
  await page.goto(`/?course=${C2}`);
  await expect(picker(page)).toContainText("761987");
  await expect(page).toHaveURL(`${BASE_URL}/`);
});

// QC L2.10: ?course= phải thắng ngay lần vẽ đầu — thanh trên không được hiện lớp đã nhớ (sai) rồi mới đổi.
test("course picker: ?course= thắng ngay từ lần vẽ đầu, không nháy lớp đã nhớ", async ({ page }) => {
  await login(page, "TEACHER", [item(C1, "761987", "TEACHER"), item(C2, "761988", "TEACHER")]);
  await page.addInitScript((c1) => {
    localStorage.setItem("ep:ui:course", c1);
    const w = window as unknown as { __seen: string[] };
    w.__seen = [];
    const rec = () => {
      const t = document.querySelector('button[aria-label^="Chọn lớp, đang xem"]')?.getAttribute("aria-label");
      if (t && w.__seen[w.__seen.length - 1] !== t) w.__seen.push(t);
    };
    new MutationObserver(rec).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  }, C1);
  await page.goto(`/?course=${C2}`);
  await expect(picker(page)).toContainText("761988");
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((t) => t.includes("761987")), `thanh trên từng hiện lớp đã nhớ: ${JSON.stringify(seen)}`).toEqual([]);
});

test("course picker: ?course= của lớp thuộc người này đè lựa chọn và được nhớ ở localStorage", async ({ page }) => {
  await login(page, "TEACHER", [item(C1, "761987", "TEACHER"), item(C2, "761988", "TEACHER")]);
  await page.goto(`/?course=${C2}`);
  await expect(picker(page)).toContainText("761988");
  await expect(page).toHaveURL(`${BASE_URL}/`);
  expect(await page.evaluate(() => localStorage.getItem("ep:ui:course"))).toBe(C2);
  await page.reload();
  await expect(picker(page)).toContainText("761988");
});

test("course picker: lớp đã lưu trữ không là mặc định và không được nhớ (US-UX91-06 AC3, P-91-9)", async ({ page }) => {
  await login(page, "TEACHER", [item(C1, "900001", "TEACHER", "ACTIVE", "ARCHIVED"), item(C2, "761988", "TEACHER")]);
  await page.goto("/");
  await expect(picker(page)).toContainText("761988"); // lớp đầu danh sách đã lưu trữ nhưng không là mặc định
  const panel = await options(page);
  await panel.getByRole("menuitem", { name: /900001/ }).click();
  await expect(picker(page)).toContainText("900001"); // xem tạm trong phiên được
  expect(await page.evaluate(() => localStorage.getItem("ep:ui:course"))).not.toBe(C1); // nhưng không ghi nhớ
  await page.reload();
  await expect(picker(page)).toContainText("761988");
  await page.evaluate((id) => localStorage.setItem("ep:ui:course", id), C1); // giá trị cũ trỏ tới lớp đã lưu trữ bị bỏ
  await page.reload();
  await expect(picker(page)).toContainText("761988");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ep:ui:course"))).toBeNull();
});

test("course picker: không lớp nào → 'Chưa có lớp'; chữ dài bị cắt có title; không tràn ở 1440 / 390", async ({ page }) => {
  const { AUDIT_SRC } = await loadAudit();
  await login(page, "STUDENT", [item(C1, "761987", "STUDENT")]);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(picker(page)).toContainText("761987");
    const a = await runAudit(page, AUDIT_SRC);
    expect(a.ell, `ell @${width}`).toEqual([]);
    expect(a.ox, `ox @${width}`).toBe(0);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await login(page, "STUDENT", []);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Chọn lớp, đang xem Chưa có lớp/ })).toBeVisible();
});

test("no course screen: SV chưa có lớp ACTIVE thấy cùng một màn ở 7 route và không gọi API lớp", async ({ page }) => {
  const courseCalls = await login(page, "STUDENT", []);
  const routes = ["/chat", "/threads", "/practice", "/library", "/calendar", "/me", "/assignments/a1"];
  for (const route of routes) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: "Bạn chưa vào lớp nào" }), route).toBeVisible();
    await expect(page.locator("main").getByRole("link", { name: "Tham gia lớp bằng mã" }), route).toHaveAttribute("href", "/join");
    await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" }), route).toHaveCount(0);
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bạn chưa vào lớp nào" })).toHaveCount(0);
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "Bạn chưa vào lớp nào" })).toHaveCount(0);
  expect(courseCalls).toEqual([]);
});

// DEF-MOB-14 (qc3 FLW-10): tài khoản THẬT, đã đăng nhập, 0 lớp thấy băng «Bản mô phỏng · dữ liệu giả» (nói sai với người dùng thật). Băng chỉ thuộc bản mô phỏng.
test("no course: phiên thật 0 lớp không có băng mô phỏng, có «Bạn chưa vào lớp nào»", async ({ page }) => {
  await login(page, "STUDENT", []);
  await page.setViewportSize({ width: 390, height: 800 });
  for (const route of ["/chat", "/"]) {
    await page.goto(route);
    await expect(page.getByRole("button", { name: /^Chọn lớp, đang xem Chưa có lớp/ }), route).toBeVisible();
    if (route === "/chat") await expect(page.getByRole("heading", { name: "Bạn chưa vào lớp nào" })).toBeVisible();
    await expect(page.getByText("Bản mô phỏng · dữ liệu giả"), route).toHaveCount(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByText("Bản mô phỏng · dữ liệu giả")).toHaveCount(0);
});

test("no course: giảng viên thật 0 lớp cũng không có băng mô phỏng", async ({ page }) => {
  await login(page, "TEACHER", []);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Chọn lớp, đang xem Chưa có lớp/ })).toBeVisible();
  await expect(page.getByText("Bản mô phỏng · dữ liệu giả")).toHaveCount(0);
});

test("mock course mapping: giảng viên chọn 761988 → màn số liệu đọc đúng lớp thật vừa chọn (P-11-165)", async ({ page }) => {
  const courseCalls = await login(page, "TEACHER", [item(C1, "761987", "TEACHER"), item(C2, "761988", "TEACHER")]);
  await page.goto("/analytics");
  await expect(picker(page)).toContainText("761987"); // lớp ở thanh trên (header không còn lặp lớp, 10.7 H3)
  const panel = await options(page);
  await panel.getByRole("menuitem", { name: /761988 · An ninh mạng/ }).click();
  await expect(picker(page)).toContainText("761988");
  await expect(page.getByText(/An ninh mạng – 761987/)).toHaveCount(0);
  await expect.poll(() => courseCalls.some((u) => u.includes(C2))).toBe(true);
});

test("mock course mapping: lớp có class_code lạ giữ mã / tên THẬT, không mượn lớp mô phỏng 761987 (10.7 lô 1)", async ({ page }) => {
  await login(page, "TEACHER", [item(C1, "999999", "TEACHER")]);
  await page.goto("/analytics");
  await expect(picker(page)).toContainText("999999");
  await expect(page.getByText(/câu hỏi trong \d+ ngày/)).toHaveCount(0); // không mượn số liệu 761987
  await expect(page.getByText(/An ninh mạng – 761987/)).toHaveCount(0);
});

// ===== US-P2-08: /admin/courses và chuông thật =====

const fulfill = (route: Route, status: number, body: unknown) =>
  status === 204 ? route.fulfill({ status, headers: cors }) : route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const apiErr = (code: string, details?: unknown, message = "m") => ({ code, message, trace_id: "b".repeat(32), details });

const course = (id: string, code: string, over: Json = {}): Json => ({
  id, class_code: code, subject_code: "INT1006", name: "An ninh mạng", semester: "2026-2027-HK1", status: "ACTIVE",
  teacher: { id: "t1", full_name: "Trần Văn Giảng" }, assistants_count: 1, students_active: 30, students_pending: 2, capacity: 30, version: 1, ...over,
});
const person = (id: string, name: string, status = "ACTIVE") => ({ id, email: `${id}@x.test`, full_name: name, role: "TEACHER", status, last_login_at: null, version: 1 });

type CoursesLog = { post: string[]; keys: Array<string | undefined>; put: string[]; assign: string[]; archive: string[] };
type CoursesHandlers = {
  post?: (body: Json, n: number) => { status: number; body: unknown };
  put?: (id: string, body: Json) => { status: number; body: unknown };
  assign?: (id: string, body: Json) => { status: number; body: unknown };
  archive?: (id: string) => { status: number; body: unknown };
};

async function openCourses(page: Page, rows: Json[], h: CoursesHandlers = {}) {
  await asJwt(page, "ADMIN");
  await page.route("**/api/v1/me/courses**", (r) => fulfill(r, 200, { items: [], next_cursor: null }));
  await page.route("**/api/v1/notifications**", (r) => fulfill(r, 200, { items: [], next_cursor: null, unread_count: 0 }));
  await page.route("**/api/v1/admin/users**", (r) => {
    const role = new URL(r.request().url()).searchParams.get("role");
    return fulfill(r, 200, { items: role === "TA" ? [{ ...person("ta1", "Lê Trợ Giảng"), role: "TA" }] : [person("t1", "Trần Văn Giảng"), person("t2", "Phạm Giảng Viên")], next_cursor: null });
  });
  const log: CoursesLog = { post: [], keys: [], put: [], assign: [], archive: [] };
  let current = rows;
  let posts = 0;
  await page.route("**/api/v1/admin/courses**", async (r) => {
    const req = r.request();
    const parts = new URL(req.url()).pathname.replace("/api/v1/admin/courses", "").split("/").filter(Boolean);
    const body = JSON.parse(req.postData() ?? "{}") as Json;
    if (req.method() === "GET") return fulfill(r, 200, { items: current, next_cursor: null });
    if (req.method() === "POST" && parts.length === 0) {
      log.post.push(req.postData() ?? "");
      log.keys.push(req.headers()["idempotency-key"]);
      const out = h.post?.(body, ++posts) ?? { status: 201, body: { ...course("new", String(body.class_code)), teacher: null } };
      if (out.status === 201) current = [course("new", String(body.class_code), { teacher: body.teacher_id ? { id: String(body.teacher_id), full_name: "Trần Văn Giảng" } : null, students_active: 0, students_pending: 0, capacity: null }), ...current];
      return fulfill(r, out.status, out.body);
    }
    if (req.method() === "PUT") {
      log.put.push(`${parts[0]} ${req.postData()}`);
      const out = h.put?.(parts[0], body) ?? { status: 200, body: course(parts[0], "761987") };
      return fulfill(r, out.status, out.body);
    }
    if (parts[1] === "assign") {
      log.assign.push(`${parts[0]} ${req.postData()}`);
      const out = h.assign?.(parts[0], body) ?? { status: 200, body: { teacher: { id: "t2", full_name: "Phạm Giảng Viên" }, assistants: [], changed: { teacher: true, added_ta: [], removed_ta: [] } } };
      return fulfill(r, out.status, out.body);
    }
    if (parts[1] === "archive") {
      log.archive.push(parts[0]);
      const out = h.archive?.(parts[0]) ?? { status: 200, body: course(parts[0], "761987", { status: "ARCHIVED" }) };
      if (out.status === 200) current = current.map((c) => (c.id === parts[0] ? { ...c, status: "ARCHIVED" } : c));
      return fulfill(r, out.status, out.body);
    }
    return r.fallback();
  });
  await page.goto("/admin/courses");
  await expect(page.getByRole("heading", { name: "Lớp học", level: 1 })).toBeVisible();
  return log;
}

async function openCourseForm(page: Page) {
  await expect(async () => {
    if (!(await page.getByLabel("Mã lớp", { exact: true }).isVisible())) await page.getByRole("button", { name: "Mở lớp" }).first().click();
    await expect(page.getByLabel("Mã lớp", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
}

test("admin courses page: bảng đúng cột, một nút chính, khung mở tại chỗ, gửi xong có dòng tĩnh, bấm đúp một lớp, lưu trữ có xác nhận nêu số", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung; 375 px kiểm trong ca riêng");
  const log = await openCourses(page, [course("c1", "761987"), course("c2", "761988", { teacher: null, students_active: 12, capacity: null })]);
  const open = page.getByRole("button", { name: "Mở lớp" });
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("data-variant", "primary");
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(1);
  for (const h of ["Mã lớp", "Học phần", "Giảng viên", "Sĩ số", "Trạng thái"]) await expect(page.getByRole("columnheader", { name: h })).toBeVisible();
  await expect(page.locator("table tbody tr")).toHaveCount(2);
  await expect(page.locator("table").getByText("30 / 30")).toBeVisible();
  await expect(page.locator("table tbody tr").filter({ hasText: "761988" }).getByText("Chưa gán")).toBeVisible();
  await expect(page.getByText("2 lớp đang chạy")).toBeVisible();

  await openCourseForm(page);
  await expect(page.getByRole("dialog")).toHaveCount(0); // khung mở tại chỗ, không modal
  await expect(page.getByRole("button", { name: "Mở lớp" })).toHaveCount(1); // nút chính ở đầu trang ẩn khi khung mở: vẫn đúng một
  await page.getByLabel("Mã lớp", { exact: true }).fill("999001");
  await page.getByLabel("Giảng viên").selectOption({ label: "Trần Văn Giảng" });
  await page.getByLabel("Lê Trợ Giảng").check();
  const submit = page.getByRole("button", { name: "Mở lớp" });
  await submit.dblclick();
  await expect(page.getByRole("status").filter({ hasText: "Đã mở lớp. Đã gửi thông báo phân công cho Trần Văn Giảng." })).toBeVisible();
  expect(log.post).toHaveLength(1);
  expect(JSON.parse(log.post[0])).toEqual({ subject_code: "INT1006", class_code: "999001", name: "An ninh mạng", semester: "2026-2027-HK1", teacher_id: "t1", ta_ids: ["ta1"] });
  expect(log.keys[0]).toMatch(/^ep-/);
  await expect(page.locator("table tbody tr")).toHaveCount(3);

  // lưu trữ: hộp xác nhận chỉ xuất hiện ở đây, nêu số
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator("table tbody tr").filter({ hasText: "761987" }).getByRole("button", { name: /Hành động cho lớp 761987/ }).click();
  await page.getByRole("menuitem", { name: "Lưu trữ lớp" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByText("Lưu trữ lớp 761987: 30 sinh viên chỉ còn quyền đọc; mã tham gia ngừng hoạt động.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu trữ lớp" }).click();
  await expect.poll(() => log.archive).toEqual(["c1"]);
  await expect(page.getByRole("status").filter({ hasText: "Đã lưu trữ lớp 761987." })).toBeVisible();
  await expect(page.locator("table tbody tr").filter({ hasText: "761987" }).getByText("Đã lưu trữ")).toBeVisible();
  await expect(page.getByRole("button", { name: /Hành động cho lớp 761987/ })).toHaveCount(0);
  expect((await page.locator("main").innerText()).toLowerCase()).not.toContain("join_code");
});

test("admin courses page: sửa và gán lại dùng PUT / assign; rỗng có lời mời mở lớp; không có đường thêm sinh viên; 375 px sạch", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung; 375 px kiểm trong ca riêng");
  const log = await openCourses(page, [course("c1", "761987")]);
  const row = page.locator("table tbody tr").filter({ hasText: "761987" });
  await row.getByRole("button", { name: /Hành động cho lớp/ }).click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await page.getByLabel("Tên lớp").fill("Tên đã sửa");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã lưu thay đổi của lớp." })).toBeVisible();
  expect(JSON.parse(log.put[0].split(" ").slice(1).join(" "))).toMatchObject({ name: "Tên đã sửa", class_code: "761987", capacity: 30, version: 1 });

  await row.getByRole("button", { name: /Hành động cho lớp/ }).click();
  await page.getByRole("menuitem", { name: "Gán lại" }).click();
  await page.getByLabel("Giảng viên").selectOption({ label: "Phạm Giảng Viên" });
  await page.getByRole("button", { name: "Gán lại" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã gán lại lớp. Đã gửi thông báo phân công cho Phạm Giảng Viên." })).toBeVisible();
  expect(JSON.parse(log.assign[0].split(" ").slice(1).join(" "))).toEqual({ teacher_id: "t2" });
  expect(log.assign[0]).not.toContain("ta_ids"); // không đụng tới trợ giảng khi không chọn

  for (const w of [/Thêm sinh viên/, /Ghi danh/]) await expect(page.getByRole("button", { name: w })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { timeout: 5000 }).toBeLessThanOrEqual(0);
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  const a = await runAudit(page, AUDIT_SRC);
  expect(a.ox).toBeLessThanOrEqual(0);
  expect(await page.evaluate(TOUCH_SRC)).toEqual([]);
});

test("admin courses page: chưa có lớp → lời mời mở lớp đầu tiên", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  await openCourses(page, []);
  await expect(page.getByText("Chưa có lớp nào")).toBeVisible();
});

test("admin courses errors: mã lớp trùng tại ô, 422 theo ô giữ chữ, gửi lại cùng khoá, sai version, sai vai, lưu trữ lại", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  const log = await openCourses(page, [course("c1", "761987"), course("c2", "761988")], {
    post: (b, n) => {
      if (b.class_code === "TRUNG") return { status: 409, body: apiErr("CONFLICT", { field: "class_code" }) };
      if (b.class_code === "SAIVAI") return { status: 422, body: apiErr("VALIDATION_FAILED", [{ field: "teacher_id", code: "ROLE_MISMATCH", message: "Người này không phải giảng viên." }]) };
      if (b.class_code === "TAMTHOI" && n < 4) return { status: 503, body: apiErr("SERVICE_UNAVAILABLE") };
      return { status: 201, body: course("new", String(b.class_code)) };
    },
    put: (id) => ({ status: 409, body: apiErr("VERSION_CONFLICT", { current_version: 5, current: course(id, "761987", { version: 5 }) }) }),
    archive: () => ({ status: 409, body: apiErr("COURSE_ARCHIVED") }),
  });
  await openCourseForm(page);
  const code = page.getByLabel("Mã lớp", { exact: true });
  const name = page.getByLabel("Tên lớp");
  await code.fill("TRUNG");
  await name.fill("Tên giữ nguyên");
  await page.getByRole("button", { name: "Mở lớp" }).click();
  await expect(page.getByText("Mã lớp này đã có.")).toBeVisible();
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveValue("Tên giữ nguyên");

  await code.fill("SAIVAI");
  await page.getByRole("button", { name: "Mở lớp" }).click();
  await expect(page.getByText("Người này không phải giảng viên.")).toBeVisible();
  await expect(name).toHaveValue("Tên giữ nguyên");

  await code.fill("TAMTHOI");
  await page.getByRole("button", { name: "Mở lớp" }).click();
  const retry = page.getByRole("alert").getByRole("button", { name: "Gửi lại" });
  await expect(retry).toBeVisible();
  const before = log.keys.length;
  await retry.click();
  await expect.poll(() => log.keys.length).toBe(before + 1);
  expect(log.keys.at(-1)).toBe(log.keys.at(-2)); // cùng Idempotency-Key
  await expect(page.getByRole("status").filter({ hasText: "Đã mở lớp." })).toBeVisible(); // gửi lại thành công: một lớp

  // sai version khi sửa
  const row = page.locator("table tbody tr").filter({ hasText: "761987" });
  await row.getByRole("button", { name: /Hành động cho lớp/ }).click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await page.getByLabel("Tên lớp").fill("Bản của tôi");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Lớp này vừa được người khác sửa. Giữ thay đổi của bạn hay dùng bản mới?")).toBeVisible();
  await expect(page.getByLabel("Tên lớp")).toHaveValue("Bản của tôi");
  await page.getByRole("button", { name: "Giữ thay đổi của tôi" }).click();
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect.poll(() => log.put.length).toBe(2);
  expect(log.put[1]).toContain('"version":5');
  await page.getByRole("button", { name: "Huỷ" }).click();

  // lưu trữ lớp đã lưu trữ
  await page.locator("table tbody tr").filter({ hasText: "761988" }).getByRole("button", { name: /Hành động cho lớp/ }).click();
  await page.getByRole("menuitem", { name: "Lưu trữ lớp" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu trữ lớp" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Lớp này đã được lưu trữ.");
});

test("bell real: chấm theo unread_count, mở khung không xoá chấm, bấm mục đánh dấu đã đọc và đi tới link, làm mới 30 s", async ({ page }) => {
  // đồng hồ cố định giữa ngày: "5 phút trước" không đổi thành "hôm qua 23:55" khi chạy trong 5 phút đầu sau nửa đêm (CI 00:02 giờ VN từng đỏ)
  const noon = new Date("2026-10-29T10:00:00+07:00");
  await page.clock.install({ time: noon });
  await asJwt(page, "TEACHER");
  // kiểm nhánh dự phòng khi SSE bị từ chối: làm mới 30 s (nhánh SSE mở 120 s có ca riêng bên dưới); trước #17 token "hết hạn" do lệch ngày làm SSE không mở một cách tình cờ
  await page.route("**/api/v1/events", (r) => r.fulfill({ status: 429, contentType: "application/json", body: "{}" }));
  await page.route("**/api/v1/me/courses**", (r) => fulfill(r, 200, { items: [item(C1, "761987", "TEACHER")], next_cursor: null }));
  const now = noon;
  const mk = (id: string, title: string, read: boolean, ageMin = 1) => ({
    id, type: "COURSE_ASSIGNED", title, body: "b", link: `/class/settings?course=${C1}`, course_id: C1, read_at: read ? now.toISOString() : null, created_at: new Date(now.getTime() - ageMin * 60_000).toISOString(),
  });
  let state = [mk("n1", "Bạn được phân công lớp An ninh mạng – 761987", false, 5)];
  const reads: string[] = [];
  let lists = 0;
  await page.route("**/api/v1/notifications**", async (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      const id = new URL(req.url()).pathname.split("/").at(-2) ?? "";
      reads.push(id);
      state = state.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n));
      return fulfill(r, 204, null);
    }
    lists++;
    return fulfill(r, 200, { items: state, next_cursor: null, unread_count: state.filter((n) => !n.read_at).length });
  });
  await page.goto("/");
  const dot = page.locator("[data-part=bell-dot]");
  await expect(dot).toHaveCount(1);
  await page.getByRole("button", { name: /^Thông báo, 1 chưa đọc/ }).click();
  const panel = page.locator("[data-part=notifications]");
  await expect(panel).toContainText("Bạn được phân công lớp An ninh mạng – 761987");
  await expect(panel).toContainText("Phân công lớp · 5 phút trước");
  await expect(dot).toHaveCount(1); // mở khung không xoá chấm

  // làm mới 30 s: thông báo mới xuất hiện
  const before = lists;
  state = [mk("n2", "Thông báo thứ hai", false, 0), ...state];
  await page.clock.runFor(31_000);
  await expect.poll(() => lists).toBeGreaterThan(before);
  await expect(page.getByRole("button", { name: /^Thông báo, 2 chưa đọc/ })).toBeVisible();

  await panel.getByRole("link", { name: /Bạn được phân công lớp An ninh mạng/ }).click();
  await expect.poll(() => reads).toEqual(["n1"]);
  // `?course=` là lớp của mình ⇒ được chọn rồi BỎ khỏi URL (SRS 4.9); đường dẫn đúng là link của thông báo
  await expect(page).toHaveURL(`${BASE_URL}/class/settings`);
  await expect(picker(page)).toContainText("761987");
  await expect(page.getByRole("button", { name: /^Thông báo, 1 chưa đọc/ })).toBeVisible();
});

// DEF-R4-10 (TC-P208-34, US-P2-08 AC11): trang đã mở, Admin gán thêm lớp → thông báo «Phân công lớp» tới thì danh sách lớp được làm mới ngay, bộ chọn lớp thấy lớp mới (không chờ staleTime 60 s).
test("bell real: thông báo Phân công lớp làm mới danh sách lớp ngay, bộ chọn có lớp mới", async ({ page }) => {
  const noon = new Date("2026-10-29T10:00:00+07:00");
  await page.clock.install({ time: noon });
  await asJwt(page, "TEACHER");
  await page.route("**/api/v1/events", (r) => r.fulfill({ status: 429, contentType: "application/json", body: "{}" }));
  let courses = [item(C1, "761987", "TEACHER")];
  let courseCalls = 0;
  await page.route("**/api/v1/me/courses**", (r) => { courseCalls++; return fulfill(r, 200, { items: courses, next_cursor: null }); });
  let state: unknown[] = [];
  await page.route("**/api/v1/notifications**", (r) => fulfill(r, 200, { items: state, next_cursor: null, unread_count: state.length }));
  await page.goto("/class/settings");
  await expect(picker(page)).toContainText("761987");
  const before = courseCalls;
  courses = [item(C1, "761987", "TEACHER"), item(C2, "761988", "TEACHER")];
  state = [{ id: "n9", type: "COURSE_ASSIGNED", title: "Bạn được phân công lớp 761988", body: "b", link: `/class/settings?course=${C2}`, course_id: C2, read_at: null, created_at: noon.toISOString() }];
  await page.clock.runFor(31_000);
  await expect.poll(() => courseCalls).toBeGreaterThan(before);
  await picker(page).click();
  await expect(page.getByRole("option", { name: /761988/ }).or(page.getByRole("menuitem", { name: /761988/ })).first()).toBeVisible();
});

// SSE MỞ (luồng không kết thúc): chuông chỉ làm mới lưới an toàn 120 s, không thăm dò 30 s (`useRealNotifications`, #17).
test("bell real sse open: không làm mới ở 30 s, làm mới ở 120 s", async ({ page }) => {
  const noon = new Date("2026-10-29T10:00:00+07:00");
  await page.clock.install({ time: noon });
  await asJwt(page, "TEACHER");
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (!url.includes("/api/v1/events")) return real(input, init);
      const enc = new TextEncoder();
      // không đóng + nhịp tim như máy chủ thật (máy canh của client nối lại nếu im quá lâu): SSE ở trạng thái "open"
      const body = new ReadableStream({
        start: (c) => {
          c.enqueue(enc.encode('retry: 3000\n\nevent: ready\ndata: {"conn_id":"c"}\n\n'));
          setInterval(() => c.enqueue(enc.encode(": hb\n\n")), 10_000);
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  });
  await page.route("**/api/v1/me/courses**", (r) => fulfill(r, 200, { items: [item(C1, "761987", "TEACHER")], next_cursor: null }));
  let lists = 0;
  await page.route("**/api/v1/notifications**", (r) => {
    lists++;
    return fulfill(r, 200, { items: [], next_cursor: null, unread_count: 0 });
  });
  await page.goto("/");
  await expect.poll(() => lists).toBeGreaterThan(0);
  await page.clock.runFor(1_000);
  const before = lists;
  await page.clock.runFor(31_000);
  expect(lists).toBe(before);
  await page.clock.runFor(95_000);
  await expect.poll(() => lists).toBeGreaterThan(before);
});

test("bell real: lỗi tải → dòng 'Chưa tải được thông báo.' không chặn app; hết chưa đọc thì chấm biến", async ({ page }) => {
  await asJwt(page, "TEACHER");
  await page.route("**/api/v1/me/courses**", (r) => fulfill(r, 200, { items: [], next_cursor: null }));
  await page.route("**/api/v1/notifications**", (r) => fulfill(r, 503, apiErr("SERVICE_UNAVAILABLE")));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await page.getByRole("button", { name: /^Thông báo/ }).click();
  await expect(page.locator("[data-part=notifications]")).toContainText("Chưa tải được thông báo.");
  await expect(page.locator("[data-part=bell-dot]")).toHaveCount(0);
});

// ===== US-P2-09: /join, /class/settings, /class/members =====

const NEW_CODE = "BX4P9TW";
type Handler = { status: number; body: unknown; headers?: Record<string, string> };

async function openJoin(page: Page, h: { preview?: (code: string) => Handler; join?: (code: string) => Handler; verified?: boolean } = {}) {
  await login(page, "STUDENT", []);
  const calls = { preview: [] as string[], join: [] as string[] };
  await page.route("**/api/v1/courses/join/preview", (r) => {
    const code = (JSON.parse(r.request().postData() ?? "{}") as { code: string }).code;
    calls.preview.push(code);
    const out = h.preview?.(code) ?? { status: 200, body: { name: "An ninh mạng", class_code: "761988", semester: "2026-2027-HK1", teachers: [{ full_name: "TS. Lê Thu Hà" }], state: "OPEN" } };
    return fulfill(r, out.status, out.body);
  });
  await page.route("**/api/v1/courses/join", (r) => {
    const code = (JSON.parse(r.request().postData() ?? "{}") as { code: string }).code;
    calls.join.push(code);
    const out = h.join?.(code) ?? { status: 200, body: { course_id: C2, status: "ACTIVE", already_member: false } };
    return fulfill(r, out.status, out.body);
  });
  return calls;
}

test("join page: ô nhập tự viết hoa và bỏ ký tự cấm, một nút chính, xem trước rồi tham gia", async ({ page }) => {
  const calls = await openJoin(page);
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "Tham gia lớp", level: 1 })).toBeVisible();
  const input = page.getByLabel("Mã tham gia");
  await expect(input).toHaveAttribute("placeholder", "Ví dụ: ABC2345");
  await expect(input).toHaveAccessibleDescription("Hỏi giảng viên để lấy mã lớp.");
  await input.fill(" bx 4p9 tw0 ILo1");
  await expect(input).toHaveValue(NEW_CODE);
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(1);
  const look = page.getByRole("button", { name: "Xem lớp" });
  await expect(look).toHaveAttribute("data-variant", "primary");
  await look.click();
  await expect(page.locator("[data-part=join-preview]")).toContainText("An ninh mạng · 761988 · TS. Lê Thu Hà · HK1 2026–2027");
  expect(calls.preview).toEqual([NEW_CODE]);
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(1); // chỉ còn `Tham gia lớp`
  await page.getByRole("button", { name: "Tham gia lớp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Bạn đã vào lớp." })).toBeVisible();
  expect(calls.join).toEqual([NEW_CODE]);
  expect((await page.locator("main").innerText()).toLowerCase()).not.toMatch(/\b(rag|pii|token|jwt|provider)\b/);
});

test("join page: cần duyệt, chờ duyệt, sai mã, đầy lớp, bị giới hạn đếm ngược, chưa xác minh email", async ({ page }) => {
  const calls = await openJoin(page, {
    preview: (code) => {
      if (code === "AAAAAAA") return { status: 404, body: apiErr("JOIN_CODE_INVALID") };
      if (code === "BBBBBBB") return { status: 429, body: { ...apiErr("RATE_LIMITED"), retry_after: 461 } };
      if (code === "CCCCCCC") return { status: 403, body: apiErr("EMAIL_NOT_VERIFIED") };
      if (code === "DDDDDDD") return { status: 200, body: { name: "An ninh mạng", class_code: "761988", semester: "2026-2027-HK1", teachers: [], state: "FULL" } };
      return { status: 200, body: { name: "An ninh mạng", class_code: "761988", semester: "2026-2027-HK1", teachers: [{ full_name: "TS. Lê Thu Hà" }], state: "REQUIRES_APPROVAL" } };
    },
    join: () => ({ status: 200, body: { course_id: C2, status: "PENDING", already_member: false } }),
  });
  await page.goto("/join");
  const input = page.getByLabel("Mã tham gia");
  const look = page.getByRole("button", { name: "Xem lớp" });

  await input.fill("AAAAAAA");
  await look.click();
  await expect(page.getByText("Mã không hợp lệ hoặc đã hết hạn. Kiểm tra lại với giảng viên.")).toBeVisible();
  await expect(input).toHaveAttribute("aria-invalid", "true");

  await input.fill("CCCCCCC");
  await look.click();
  await expect(page.getByText("Hãy xác minh email trước khi vào lớp.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Gửi lại email xác minh" })).toHaveAttribute("href", "/verify-email");

  await input.fill("DDDDDDD");
  await look.click();
  await expect(page.locator("[data-part=join-preview]").getByText("Lớp đã đủ sĩ số. Hãy báo giảng viên.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tham gia lớp" })).toHaveCount(0);

  await input.fill("BBBBBBB");
  await look.click();
  await expect(page.getByText(/Bạn đã thử quá nhiều lần\. Thử lại sau 07:4\d\./)).toBeVisible();
  await expect(look).toBeDisabled();

  await input.fill("EEEEEEE"); // sửa mã không bỏ khoá khi còn đếm ngược
  await expect(look).toBeDisabled();
  expect(calls.preview).toEqual(["AAAAAAA", "CCCCCCC", "DDDDDDD", "BBBBBBB"]);
});

test("join page: lớp cần duyệt hiện câu cần duyệt và kết quả chờ duyệt", async ({ page }) => {
  await openJoin(page, {
    preview: () => ({ status: 200, body: { name: "An ninh mạng", class_code: "761988", semester: "2026-2027-HK1", teachers: [], state: "REQUIRES_APPROVAL" } }),
    join: () => ({ status: 200, body: { course_id: C2, status: "PENDING", already_member: false } }),
  });
  await page.goto("/join");
  await page.getByLabel("Mã tham gia").fill(NEW_CODE);
  await page.getByRole("button", { name: "Xem lớp" }).click();
  await expect(page.getByText("Lớp này cần giảng viên duyệt.")).toBeVisible();
  await page.getByRole("button", { name: "Tham gia lớp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã gửi yêu cầu, chờ giảng viên duyệt." })).toBeVisible();
});

test("join page: 375 px sạch (tràn ngang, vùng chạm, chữ bị cắt)", async ({ page }) => {
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  await openJoin(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/join");
  await page.getByLabel("Mã tham gia").fill(NEW_CODE);
  await page.getByRole("button", { name: "Xem lớp" }).click();
  await expect(page.locator("[data-part=join-preview]")).toBeVisible();
  const a = await runAudit(page, AUDIT_SRC);
  expect(a.ox).toBeLessThanOrEqual(0);
  expect(a.cut).toEqual([]);
  expect(await page.evaluate(TOUCH_SRC)).toEqual([]);
});

test("join link login redirect: /join/<mã> chưa đăng nhập → /login?next=… → quay lại, xem trước ngay, mã rời khỏi URL", async ({ page }) => {
  let logged = false;
  const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
  await page.route("**/api/v1/auth/refresh", (r) => (logged ? fulfill(r, 200, sessionBody("STUDENT")) : fulfill(r, 401, apiErr("UNAUTHENTICATED"))));
  await page.route("**/api/v1/auth/login", (r) => {
    logged = true;
    return r.fulfill({ status: 200, contentType: "application/json", headers: { ...cors, "Set-Cookie": "ep_rt=x; Path=/api/v1/auth; HttpOnly" }, body: JSON.stringify(sessionBody("STUDENT")) });
  });
  await page.route("**/api/v1/me/courses**", (r) => fulfill(r, 200, { items: [], next_cursor: null }));
  await page.route("**/api/v1/notifications**", (r) => fulfill(r, 200, { items: [], next_cursor: null, unread_count: 0 }));
  const previews: string[] = [];
  await page.route("**/api/v1/courses/join/preview", (r) => {
    previews.push((JSON.parse(r.request().postData() ?? "{}") as { code: string }).code);
    return fulfill(r, 200, { name: "An ninh mạng", class_code: "761988", semester: "2026-2027-HK1", teachers: [{ full_name: "TS. Lê Thu Hà" }], state: "OPEN" });
  });
  await page.goto(`/join/${NEW_CODE}`);
  await expect(page).toHaveURL(`${BASE_URL}/login?next=%2Fjoin%2F${NEW_CODE}`);
  await page.getByLabel("Email").fill("sv.moi@edupilot.local");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Edupilot#2026-demo");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator("[data-part=join-preview]")).toContainText("An ninh mạng · 761988");
  expect(previews).toEqual([NEW_CODE]);
  await expect(page).toHaveURL(`${BASE_URL}/join`); // mã không còn trong thanh địa chỉ
});

test("join page: /join/<mã> gửi Referrer-Policy no-referrer và Cache-Control no-store", async ({ request }) => {
  const res = await request.get(`/join/${NEW_CODE}`);
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
  expect(res.headers()["cache-control"]).toContain("no-store");
  const res2 = await request.get("/join");
  expect(res2.headers()["referrer-policy"]).toBe("no-referrer");
});

// --- /class/settings ---

type Info = { join_code: string; join_url: string; enabled: boolean; expires_at: string | null; require_approval: boolean; allowed_email_domain: string | null; capacity: number | null; active_students: number; pending: number; version: number };
const info = (over: Partial<Info> = {}): Info => ({ join_code: "AN7K2MQ", join_url: "https://localhost/join/AN7K2MQ", enabled: true, expires_at: null, require_approval: false, allowed_email_domain: null, capacity: null, active_students: 24, pending: 2, version: 1, ...over });

async function openSettings(page: Page, role: "TEACHER" | "TA", h: { put?: (b: Json) => Handler; before?: () => Promise<void> } = {}) {
  await login(page, role, [item(C1, "761988", role)]);
  await h.before?.();
  let cur = info();
  const log = { put: [] as Json[], regen: 0, gets: 0 };
  await page.route(`**/api/v1/courses/${C1}/join-code`, (r) => { log.gets++; return fulfill(r, 200, cur); });
  await page.route(`**/api/v1/courses/${C1}/join-code/regenerate`, (r) => {
    log.regen++;
    cur = info({ join_code: NEW_CODE, join_url: `https://localhost/join/${NEW_CODE}`, version: cur.version + 1 });
    return fulfill(r, 200, { join_code: NEW_CODE, join_url: cur.join_url, version: cur.version });
  });
  await page.route(`**/api/v1/courses/${C1}/join-settings`, (r) => {
    const b = JSON.parse(r.request().postData() ?? "{}") as Json;
    log.put.push(b);
    const out = h.put?.(b) ?? { status: 200, body: (cur = info({ ...cur, enabled: b.enabled as boolean, require_approval: b.require_approval as boolean, capacity: b.capacity as number | null, allowed_email_domain: b.allowed_email_domain as string | null, version: cur.version + 1 })) };
    return fulfill(r, out.status, out.body);
  });
  await page.goto("/class/settings");
  await expect(page.getByRole("heading", { name: "Mã và cài đặt tham gia", level: 1 })).toBeVisible();
  return log;
}

test("class settings guidance flags: bốn công tắc đúng nhãn AC5, trạng thái Bật/Tắt, lạc quan + Hoàn tác; «Ca kiểm thử» khoá với giảng viên; TA không thấy khối", async ({ page }) => {
  const flags = ["GRADING_GUIDANCE", "THREAD_SUGGEST", "QUESTION_HINTS", "REGRESSION_CAPTURE"].map((feature) => ({ feature, enabled: false, version: 1, can_edit: feature !== "REGRESSION_CAPTURE" }));
  const puts: Json[] = [];
  await openSettings(page, "TEACHER", {
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}/guidance-flags`, (r) => fulfill(r, 200, { items: flags }));
      await page.route(`**/api/v1/courses/${C1}/guidance-flags/*`, (r) => {
        const b = JSON.parse(r.request().postData() ?? "{}") as Json;
        puts.push({ path: new URL(r.request().url()).pathname.split("/").pop(), ...b });
        return fulfill(r, 200, { feature: "GRADING_GUIDANCE", enabled: b.enabled, version: (b.version as number) + 1, can_edit: true });
      });
    },
  });
  const box = page.locator("[data-part=guidance-flags]");
  await expect(box.getByRole("switch")).toHaveCount(4);
  await expect(box.locator("label")).toHaveText(["Lưu ý chấm", "Ca kiểm thử", "Gợi ý câu hỏi tương tự", "Gợi ý khi sinh câu hỏi"]);
  await expect(box.getByRole("switch", { name: "Ca kiểm thử" })).toBeDisabled();
  const row = box.locator("[data-feature=GRADING_GUIDANCE]");
  const flag = row.getByRole("switch", { name: "Lưu ý chấm" });
  await expect(flag).not.toBeChecked();
  await flag.click();
  await expect(flag).toBeChecked(); // lạc quan
  await expect(row.locator("[data-part=undo-line]")).toContainText("Đã bật Lưu ý chấm");
  await row.getByRole("button", { name: "Hoàn tác" }).click();
  await expect.poll(() => puts.length).toBe(2);
  expect(puts[0]).toEqual({ path: "GRADING_GUIDANCE", enabled: true, version: 1 });
  expect(puts[1]).toEqual({ path: "GRADING_GUIDANCE", enabled: false, version: 2 });
  await expect(flag).not.toBeChecked();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openSettings(page, "TA");
  await expect(page.locator("[data-part=guidance-flags]")).toHaveCount(0);
});

test("class settings guidance flags: 409 do người khác vừa sửa → hàng tải lại đúng giá trị máy chủ + báo tại chỗ (DEF-R106S-01, TC-G01-17)", async ({ page }) => {
  const server = { enabled: true, version: 4 }; // tab khác đã bật
  const flags = () => ["GRADING_GUIDANCE", "THREAD_SUGGEST", "QUESTION_HINTS", "REGRESSION_CAPTURE"].map((feature) => ({ feature, enabled: feature === "GRADING_GUIDANCE" ? server.enabled : false, version: feature === "GRADING_GUIDANCE" ? server.version : 1, can_edit: true }));
  let first = true; // lần tải đầu trả bản CŨ (tab này mở trước khi tab kia sửa)
  await openSettings(page, "TEACHER", {
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}/guidance-flags`, (r) => {
        const items = flags();
        if (first) { first = false; items[0] = { ...items[0], enabled: false, version: 3 }; }
        return fulfill(r, 200, { items });
      });
      await page.route(`**/api/v1/courses/${C1}/guidance-flags/*`, (r) => fulfill(r, 409, { code: "VERSION_CONFLICT", message: "m", trace_id: "t", details: { version: 4 } }));
    },
  });
  const row = page.locator("[data-part=guidance-flags] [data-feature=GRADING_GUIDANCE]");
  const flag = row.getByRole("switch", { name: "Lưu ý chấm" });
  await expect(flag).not.toBeChecked();
  await flag.click();
  await expect(row.getByText("Thử lại")).toBeVisible(); // báo tại chỗ
  await expect(flag).toBeChecked(); // hàng đã tải lại: công tắc theo máy chủ (bật), không nói dối «tắt»
});

test("class settings page: mã lớn, sao chép, tạo lại mã có xác nhận nêu số; màn không có nút chính và không ghi cài đặt", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const log = await openSettings(page, "TEACHER");
  await expect(page.locator("[data-part=join-code]")).toHaveText("AN7K2MQ");
  await page.getByRole("button", { name: "Sao chép mã" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã sao chép" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("AN7K2MQ");
  await page.getByRole("button", { name: "Sao chép liên kết" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://localhost/join/AN7K2MQ");

  const regen = page.getByRole("button", { name: "Tạo lại mã" });
  await expect(regen).not.toHaveAttribute("data-variant", "primary");
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(0);
  await regen.click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("Tạo lại mã cho lớp 761988?");
  await expect(dlg).toContainText("Mã cũ sẽ ngừng hoạt động ngay. 24 sinh viên đang ở trong lớp không bị ảnh hưởng.");
  await dlg.getByRole("button", { name: "Tạo lại mã" }).click();
  await expect(page.locator("[data-part=join-code]")).toHaveText(NEW_CODE);
  expect(log.regen).toBe(1);
  expect(log.put).toEqual([]); // sao chép và tạo lại mã không đụng tới cài đặt tham gia
});

// --- Cài đặt lớp tự lưu (US-UIR-07, S07-1…S07-6): một máy chủ giả cho cả hai địa chỉ ghi ---

const CAP_MSG = "Sĩ số là số nguyên từ 1 đến 1.000.";
const CONFLICT_MSG = "Cài đặt này vừa được người khác đổi. Giữ thay đổi của bạn hay dùng bản mới?";
const STALE_MSG = "Vừa có người đổi. Đã nạp lại giá trị mới.";
const TWO = [item(C1, "761988", "TEACHER"), item(C2, "761987", "TEACHER")];
const JOIN_KEYS = ["allowed_email_domain", "capacity", "enabled", "expires_at", "require_approval", "version"];

type Lane = "join" | "settings";
type Hook = (lane: Lane, n: number, body: Json) => Handler | undefined | Promise<Handler | undefined>;
const gate = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  return { wait: promise, open: resolve };
};
/** Giữ PUT đầu của `lane` (mặc định mọi địa chỉ) cho tới khi `open()`; PUT đó rồi chạy bình thường. */
const holdFirst = (g: { wait: Promise<void> }, lane?: Lane): Hook => async (l, n) => {
  if (n === 1 && (!lane || l === lane)) await g.wait;
  return undefined;
};

/**
 * Máy chủ giả của một lớp. `join-settings` và `/settings` dùng CHUNG `courses.version`: ghi đúng version thì +1, lệch thì 409 VERSION_CONFLICT.
 * `log.overlap` đếm PUT chạy chồng nhau cùng lớp; `other()` là người khác ghi xen giữa.
 */
type CourseFixture = { version?: number; join?: Partial<Info>; attendance?: Json; hook?: Hook };
async function courseApi(page: Page, id: string, o: CourseFixture = {}) {
  const st = { version: o.version ?? 3, join: info(o.join), cfg: { escalation_threshold: "0.80", risk: { ...RISK0 } as Json, attendance: { self_checkin: false, rotate_seconds: 10, late_after_min: 15, require: "WEB", ...o.attendance } as Json, allow_study_time_opt_out: false } };
  const log = { puts: [] as { lane: Lane; body: Json }[], conflicts: 0, running: 0, overlap: 0 };
  const joinView = () => ({ ...st.join, version: st.version });
  const detail = () => ({ id, class_code: "761988", settings: { escalation_threshold: st.cfg.escalation_threshold, version: st.version, risk: st.cfg.risk }, attendance: st.cfg.attendance, allow_study_time_opt_out: st.cfg.allow_study_time_opt_out, counts: { students_active: 0, students_pending: 0 } });
  const write = (lane: Lane, apply: (b: Json) => void) => async (r: Route) => {
    const body = JSON.parse(r.request().postData() ?? "{}") as Json;
    log.puts.push({ lane, body });
    if (++log.running > 1) log.overlap++;
    try {
      const forced = await o.hook?.(lane, log.puts.filter((p) => p.lane === lane).length, body);
      if (forced) return await fulfill(r, forced.status, forced.body);
      if (body.version !== st.version) {
        log.conflicts++;
        return await fulfill(r, 409, apiErr("VERSION_CONFLICT", { current_version: st.version, current: lane === "join" ? joinView() : detail() }));
      }
      apply(body);
      st.version++;
      return await fulfill(r, 200, lane === "join" ? joinView() : detail());
    } finally {
      log.running--;
    }
  };
  await page.route(`**/api/v1/courses/${id}/join-code`, (r) => fulfill(r, 200, joinView()));
  await page.route(`**/api/v1/courses/${id}/join-settings`, write("join", (b) => {
    st.join = { ...st.join, enabled: b.enabled as boolean, require_approval: b.require_approval as boolean, expires_at: b.expires_at as string | null, capacity: b.capacity as number | null, allowed_email_domain: b.allowed_email_domain as string | null };
  }));
  await page.route(`**/api/v1/courses/${id}/settings`, write("settings", (b) => {
    if (b.escalation_threshold !== undefined) st.cfg.escalation_threshold = b.escalation_threshold as string;
    if (b.risk) st.cfg.risk = { ...st.cfg.risk, ...(b.risk as Json) };
    if (b.attendance) st.cfg.attendance = b.attendance as Json;
    if (b.allow_study_time_opt_out !== undefined) st.cfg.allow_study_time_opt_out = b.allow_study_time_opt_out as boolean;
  }));
  await page.route(`**/api/v1/courses/${id}`, (r) => fulfill(r, 200, detail()));
  const bodies = (lane: Lane) => log.puts.filter((p) => p.lane === lane).map((p) => p.body);
  return { st, log, join: () => bodies("join"), settings: () => bodies("settings"), other: (join: Partial<Info> = {}) => { st.join = { ...st.join, ...join }; st.version++; } };
}

/** Mở `/class/settings`; `items` có hai lớp thì lớp thứ hai (C2, version 20, mã ZZ9ZZ99) cũng có máy chủ giả, trả ở `second`. */
async function openCourse(page: Page, role: "TEACHER" | "TA", o: CourseFixture & { items?: unknown[] } = {}) {
  await login(page, role, o.items ?? [item(C1, "761988", role)]);
  const api = await courseApi(page, C1, o);
  const second = o.items ? await courseApi(page, C2, { version: 20, join: { join_code: "ZZ9ZZ99", join_url: "https://localhost/join/ZZ9ZZ99" } }) : undefined;
  await page.goto("/class/settings");
  await expect(page.getByRole("heading", { name: "Mã và cài đặt tham gia", level: 1 })).toBeVisible();
  await expect(capacityBox(page)).toBeVisible();
  return { ...api, second: second! };
}

const approval = (page: Page) => page.getByRole("switch", { name: "Cần giảng viên duyệt" });
const studyTime = (page: Page) => page.getByRole("switch", { name: "Cho sinh viên tắt đo thời gian học" });
const capacityBox = (page: Page) => page.getByLabel("Giới hạn sĩ số");
const domainBox = (page: Page) => page.getByLabel("Giới hạn tên miền email");
const failedRow = (page: Page) => page.getByRole("alert").filter({ hasText: "Chưa lưu được" });

test("class settings tự lưu: công tắc gửi ngay PUT đầu version 2, mọi PUT đủ năm trường ở version mới nhất, không nút lưu, GET khớp (S07-1/2)", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", { version: 2 });
  await expect(page.getByRole("button", { name: "Lưu cài đặt" })).toHaveCount(0);
  await expect(page.getByText("Đã lưu cài đặt.")).toHaveCount(0);
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(0);
  await approval(page).click();
  await expect.poll(() => api.join().length).toBe(1); // không đợi mốc 400/800 ms
  expect(api.join()[0]).toEqual({ enabled: true, require_approval: true, expires_at: null, capacity: null, allowed_email_domain: null, version: 2 });
  await capacityBox(page).fill("40");
  await domainBox(page).fill("ptit.edu.vn"); // rời ô sĩ số: lưu ngay
  await domainBox(page).blur();
  await expect.poll(() => api.st.join).toMatchObject({ require_approval: true, capacity: 40, allowed_email_domain: "ptit.edu.vn" });
  api.join().forEach((b, i) => {
    expect(Object.keys(b).sort()).toEqual(JOIN_KEYS);
    expect(b.version).toBe(2 + i); // mỗi PUT mang đúng version máy chủ vừa trả
  });
  expect(api.log.conflicts).toBe(0);
  expect(api.st.version).toBe(2 + api.join().length);
  await page.goto("/class/settings");
  await expect(approval(page)).toBeChecked();
  await expect(capacityBox(page)).toHaveValue("40");
  await expect(domainBox(page)).toHaveValue("ptit.edu.vn");
});

test("class settings: placeholder «Không giới hạn» / «truong.edu.vn», ngày gửi ngay, «Bỏ hạn» chỉ khi đã có ngày (S07-7/8)", async ({ page }) => {
  const api = await openCourse(page, "TEACHER");
  await expect(capacityBox(page)).toHaveAttribute("placeholder", "Không giới hạn");
  await expect(domainBox(page)).toHaveAttribute("placeholder", "truong.edu.vn");
  await expect(page.getByText("Để trống nếu không giới hạn.")).toHaveCount(0);
  await expect(page.getByText(/Ví dụ ptit\.edu\.vn/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bỏ hạn" })).toHaveCount(0);
  await page.getByLabel("Hết hạn").fill("2026-12-31");
  await expect.poll(() => api.join().length).toBe(1);
  expect(api.join()[0]).toMatchObject({ expires_at: "2026-12-31T23:59:59+07:00", version: 3 });
  await page.getByRole("button", { name: "Bỏ hạn" }).click();
  await expect.poll(() => api.join().length).toBe(2);
  expect(api.join()[1]).toMatchObject({ expires_at: null, version: 4 });
  await expect(page.getByRole("button", { name: "Bỏ hạn" })).toHaveCount(0);
});

test("class settings: thanh trượt lưu đúng 400 ms sau lần kéo cuối (S07 bảng lưu)", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  const api = await openCourse(page, "TEACHER");
  await page.clock.pauseAt(new Date(Date.now() + 30_000));
  await page.getByRole("slider", { name: "Vắng nhiều từ" }).fill("5");
  await page.clock.runFor(399);
  await page.waitForTimeout(150);
  expect(api.settings()).toHaveLength(0);
  await page.clock.runFor(1);
  await expect.poll(() => api.settings().length).toBe(1);
  expect(api.settings()[0]).toMatchObject({ risk: { absent_alert: 5 }, version: 3 });
});

test("class settings: công tắc gửi ngay, ô sĩ số lưu đúng 800 ms sau phím cuối, rời ô lưu ngay (S07 bảng lưu)", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  const api = await openCourse(page, "TEACHER");
  await page.clock.pauseAt(new Date(Date.now() + 30_000));
  await approval(page).click(); // đồng hồ đứng: nếu còn đợi mốc thì không bao giờ có PUT
  await expect.poll(() => api.join().length).toBe(1);
  await capacityBox(page).fill("40");
  await page.clock.runFor(799);
  await page.waitForTimeout(150);
  expect(api.join()).toHaveLength(1);
  await page.clock.runFor(1);
  await expect.poll(() => api.join().length).toBe(2);
  expect(api.join()[1]).toMatchObject({ capacity: 40, version: 4 });
  await domainBox(page).fill("ptit.edu.vn");
  await domainBox(page).blur(); // đồng hồ đứng: chỉ rời ô mới gửi được
  await expect.poll(() => api.join().length).toBe(3);
  expect(api.join()[2]).toMatchObject({ capacity: 40, allowed_email_domain: "ptit.edu.vn", version: 5 });
});

test("class settings: giữ PUT đầu /settings, đổi ba mục khác nhau → đúng một PUT kế mang cả ba, version vừa nhận, không 409, GET khớp (S07-3)", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "settings") });
  await page.getByRole("switch", { name: "Điểm danh bằng mã" }).click();
  await expect.poll(() => api.settings().length).toBe(1);
  expect(api.settings()[0]).toMatchObject({ version: 3, attendance: { self_checkin: true } });
  await page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" }).fill("0.65");
  await page.getByRole("slider", { name: "Vắng nhiều từ" }).fill("5");
  await studyTime(page).click();
  await page.waitForTimeout(1_000); // quá mốc 400 ms: PUT đầu còn chạy nên chưa gửi gì thêm
  expect(api.settings()).toHaveLength(1);
  g.open();
  await expect.poll(() => api.settings().length).toBe(2);
  expect(api.settings()[1]).toMatchObject({ version: 4, escalation_threshold: "0.65", risk: { absent_alert: 5 }, allow_study_time_opt_out: true });
  await page.waitForTimeout(1_000);
  expect(api.settings()).toHaveLength(2);
  expect(api.log).toMatchObject({ conflicts: 0, overlap: 0 });
  expect(api.st.version).toBe(5);
  await expect(page.getByText(STALE_MSG)).toHaveCount(0);
  await page.goto("/class/settings");
  await expect(page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" })).toHaveValue("0.65");
  await expect(page.getByRole("slider", { name: "Vắng nhiều từ" })).toHaveValue("5");
  await expect(studyTime(page)).toBeChecked();
  await expect(page.getByRole("switch", { name: "Điểm danh bằng mã" })).toBeChecked();
});

for (const [first, second] of [["join", "settings"], ["settings", "join"]] as const) {
  test(`class settings: một lớp chỉ một PUT tại một lúc, ${first} rồi ${second} dùng đúng version vừa nhận (S07-3, courses.version chung)`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, first) });
    const touch = { join: () => approval(page).click(), settings: () => studyTime(page).click() };
    await touch[first]();
    await expect.poll(() => api.log.puts.length).toBe(1);
    await touch[second]();
    await page.waitForTimeout(700);
    expect(api.log.puts).toHaveLength(1); // bên kia xếp hàng, không gửi chồng
    g.open();
    await expect.poll(() => api.log.puts.length).toBe(2);
    expect(api.log.puts[0]).toMatchObject({ lane: first, body: { version: 3 } });
    expect(api.log.puts[1]).toMatchObject({ lane: second, body: { version: 4 } });
    expect(api.log).toMatchObject({ conflicts: 0, overlap: 0 });
    expect(api.st.version).toBe(5);
  });
}

for (const lane of ["join", "settings"] as const) {
  test(`class settings: người khác ghi xen giữa lúc PUT ${lane} đang chạy → đúng một 409, không tự gửi lại (S07-4)`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, lane) });
    await (lane === "join" ? approval(page) : studyTime(page)).click();
    await expect.poll(() => api.log.puts.length).toBe(1);
    api.other();
    g.open();
    await expect(page.getByText(lane === "join" ? CONFLICT_MSG : STALE_MSG)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(api.log.conflicts).toBe(1);
    expect(api.log.puts).toHaveLength(1);
  });
}

test("class settings: máy chủ đã ghi nhưng mất xác nhận → hàng kia không tự nâng version (P-11-319)", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", {
    hook: async (lane) => {
      if (lane !== "join") return;
      await g.wait;
      return { status: 500, body: apiErr("INTERNAL") };
    },
  });
  await approval(page).click();
  await expect.poll(() => api.log.puts.length).toBe(1);
  await studyTime(page).click();
  api.other({ require_approval: true }); // ghi đã tới máy chủ, nhưng phản hồi thành công không về client
  g.open();
  await expect(failedRow(page)).toBeVisible();
  await expect(page.getByText(STALE_MSG)).toBeVisible();
  expect(api.log.puts).toEqual([
    { lane: "join", body: { enabled: true, require_approval: true, expires_at: null, capacity: null, allowed_email_domain: null, version: 3 } },
    { lane: "settings", body: { allow_study_time_opt_out: true, version: 3 } },
  ]);
  expect(api.log.conflicts).toBe(1);
  expect(api.st.cfg.allow_study_time_opt_out).toBe(false);
});

test("class settings: đổi lớp không mang version của lớp cũ; PUT lớp mới theo version của chính nó", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", { items: TWO });
  await approval(page).click();
  await expect.poll(() => api.st.version).toBe(4);
  await (await options(page)).getByRole("menuitem", { name: /761987 · An ninh mạng/ }).click();
  await expect(page.locator("[data-part=join-code]")).toHaveText("ZZ9ZZ99");
  await approval(page).click();
  await expect.poll(() => api.second.join().length).toBe(1);
  await studyTime(page).click();
  await expect.poll(() => api.second.settings().length).toBe(1);
  expect(api.second.join()[0]).toMatchObject({ require_approval: true, version: 20 });
  expect(api.second.settings()[0]).toMatchObject({ allow_study_time_opt_out: true, version: 21 });
  expect(api.log.puts).toHaveLength(1); // lớp cũ không nhận thêm PUT nào
});

for (const code of [200, 409] as const) {
  test(`class settings: gõ «abc» ở sĩ số lúc tên miền đang lưu, máy chủ trả ${code} → không gửi «abc», chữ và focus còn, GET giữ sĩ số cũ (S07-2, AC3)`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "join") });
    await domainBox(page).fill("truong.edu.vn");
    await domainBox(page).blur();
    await expect.poll(() => api.join().length).toBe(1); // đang lưu
    const capacity = capacityBox(page);
    await capacity.click();
    await capacity.pressSequentially("abc");
    await expect(page.getByText(CAP_MSG)).toBeVisible();
    if (code === 409) api.other({ allowed_email_domain: "khac.edu.vn" });
    g.open();
    if (code === 200) await expect.poll(() => api.st.join.allowed_email_domain).toBe("truong.edu.vn");
    else await expect(page.getByRole("button", { name: "Giữ thay đổi của tôi" })).toBeVisible();
    await expect(capacity).toHaveValue("abc");
    await expect(capacity).toBeFocused();
    await expect(page.getByText(CAP_MSG)).toBeVisible();
    await page.waitForTimeout(1_000); // quá mốc 800 ms
    expect(api.join()).toHaveLength(1);
    expect(api.join().every((b) => b.capacity === null)).toBe(true);
    expect(api.st.join.capacity).toBeNull();
  });
}

test("class settings 422: lỗi tại dòng sĩ số, giữ chữ «3», GET giữ giá trị đã lưu, không tự gửi lại (AC4)", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", {
    hook: (lane) => lane === "join" ? { status: 422, body: apiErr("VALIDATION_FAILED", [{ field: "capacity", code: "CAPACITY_BELOW_ACTIVE", message: "Sĩ số không được nhỏ hơn số sinh viên đang học." }]) } : undefined,
  });
  await capacityBox(page).fill("3");
  await capacityBox(page).blur();
  await expect(page.getByText("Sĩ số không được nhỏ hơn số sinh viên đang học.")).toBeVisible();
  await expect(capacityBox(page)).toHaveValue("3");
  await page.waitForTimeout(1_000);
  expect(api.join()).toHaveLength(1);
  expect(api.st.join.capacity).toBeNull();
});

test("class settings 500: «Chưa lưu được» tại dòng, công tắc quay về giá trị cũ, «Thử lại» gửi lại cùng version (AC4)", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", { hook: (lane, n) => lane === "join" && n === 1 ? { status: 500, body: apiErr("INTERNAL_ERROR") } : undefined });
  await approval(page).click();
  await expect(failedRow(page)).toBeVisible();
  await expect(approval(page)).not.toBeChecked();
  expect(api.st.join.require_approval).toBe(false);
  expect(api.join()).toHaveLength(1);
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(approval(page)).toBeChecked();
  expect(api.join()).toHaveLength(2);
  expect(api.join()[1]).toMatchObject({ require_approval: true, version: 3 });
});

test("class settings 409 nghiệp vụ COURSE_HAS_STUDENTS: báo lý do lớp đã có sinh viên, không báo có người sửa, không tự gửi lại (S07-4)", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", { hook: (lane) => lane === "settings" ? { status: 409, body: apiErr("COURSE_HAS_STUDENTS") } : undefined });
  await studyTime(page).click();
  await expect(page.getByText("Lớp đã có sinh viên")).toBeVisible();
  await expect(page.getByText(STALE_MSG)).toHaveCount(0);
  await page.waitForTimeout(1_000);
  expect(api.settings()).toHaveLength(1);
  await expect(studyTime(page)).not.toBeChecked();
});

for (const choice of ["Giữ thay đổi của tôi", "Dùng bản mới"] as const) {
  test(`class settings 409 VERSION_CONFLICT: «${choice}» chỉ xử lý dòng xung đột, nháp dòng khác không bị ghi đè (S07-4)`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "join") });
    await approval(page).click(); // PUT đầu bị giữ
    await expect.poll(() => api.join().length).toBe(1);
    await capacityBox(page).fill("40");
    await domainBox(page).fill("ptit.edu.vn");
    await domainBox(page).blur();
    api.other({ enabled: false }); // người khác ghi xen giữa: PUT đầu giờ lệch version
    g.open();
    // hai nháp còn lại được ghép lên bản mới nhất; chỉ dòng «Cần giảng viên duyệt» chờ người dùng chọn
    await expect.poll(() => api.st.join).toMatchObject({ enabled: false, require_approval: false, capacity: 40, allowed_email_domain: "ptit.edu.vn" });
    await expect(page.getByText(CONFLICT_MSG)).toHaveCount(1);
    await expect(capacityBox(page)).toHaveValue("40");
    await expect(domainBox(page)).toHaveValue("ptit.edu.vn");
    const sent = api.join().length;
    const version = api.st.version;
    await page.getByRole("button", { name: choice }).click();
    if (choice === "Giữ thay đổi của tôi") {
      await expect.poll(() => api.join().length).toBe(sent + 1);
      expect(api.join()[sent]).toEqual({ enabled: false, require_approval: true, expires_at: null, capacity: 40, allowed_email_domain: "ptit.edu.vn", version });
      await expect(approval(page)).toBeChecked();
    } else {
      await expect(approval(page)).not.toBeChecked();
      await page.waitForTimeout(500);
      expect(api.join()).toHaveLength(sent);
    }
    await expect(page.getByRole("button", { name: "Giữ thay đổi của tôi" })).toHaveCount(0);
    await expect(capacityBox(page)).toHaveValue("40");
    await expect(domainBox(page)).toHaveValue("ptit.edu.vn");
  });
}

for (const lane of ["join", "settings"] as const) {
  test(`class settings review: GET ngoài v7 không nâng base ${lane} đang gõ (P-11-319)`, async ({ page }) => {
    await page.clock.install();
    const api = await openCourse(page, "TEACHER");
    const threshold = page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
    await expect(threshold).toBeEnabled();
    await page.clock.pauseAt(new Date(Date.now() + 2000));
    await (lane === "join" ? capacityBox(page).fill("40") : threshold.fill("0.65"));
    api.st.version = 7;
    api.st.join = { ...api.st.join, capacity: 900, require_approval: true };
    api.st.cfg.escalation_threshold = "0.90";
    api.st.cfg.risk.absent_alert = 6;
    const refreshed = page.waitForResponse((r) => r.url().endsWith(lane === "join" ? `/courses/${C1}/join-code` : `/courses/${C1}`));
    await page.evaluate(() => {
      window.dispatchEvent(new Event("offline"));
      window.dispatchEvent(new Event("online"));
    });
    await refreshed;
    await page.clock.runFor(20);
    if (lane === "join") await expect(approval(page)).toBeChecked();
    else await expect(page.getByRole("slider", { name: "Vắng nhiều từ" })).toHaveValue("6");
    expect(api.log.puts).toEqual([]);
    await page.clock.runFor(800);
    await expect(page.getByText(lane === "join" ? CONFLICT_MSG : STALE_MSG)).toBeVisible();
    expect(api.log.puts).toHaveLength(1);
    expect(api.log.puts[0]).toMatchObject({ lane, body: { version: 3 } });
    expect(api.st.join.capacity).toBe(900);
    expect(api.st.cfg.escalation_threshold).toBe("0.90");
  });
}

test("class settings review: GET khi nháp đang xếp sau địa chỉ kia không lách 409", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "settings") });
  await studyTime(page).click();
  await expect.poll(() => api.settings().length).toBe(1);
  await capacityBox(page).fill("40");
  await capacityBox(page).blur();
  api.st.version = 7;
  api.st.join = { ...api.st.join, capacity: 900, require_approval: true };
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await expect(approval(page)).toBeChecked();
  expect(api.log.puts).toHaveLength(1);
  g.open();
  await expect(page.getByText(CONFLICT_MSG)).toBeVisible();
  expect(api.join()).toHaveLength(1);
  expect(api.join()[0]).toMatchObject({ capacity: 40, version: 3 });
  expect(api.st.join.capacity).toBe(900);
  expect(api.log.conflicts).toBe(2);
});

test("class settings review: join 409 → sai → sửa hợp lệ không tự ghi, Giữ gửi đúng nháp mới", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "join") });
  await capacityBox(page).fill("40");
  await capacityBox(page).blur();
  await expect.poll(() => api.join().length).toBe(1);
  api.other({ capacity: 90 });
  g.open();
  const keep = page.getByRole("button", { name: "Giữ thay đổi của tôi" });
  await expect(keep).toBeEnabled();
  await capacityBox(page).fill("abc");
  await expect(page.getByText(CAP_MSG)).toBeVisible();
  await expect(keep).toBeDisabled();
  await capacityBox(page).fill("60");
  await capacityBox(page).blur();
  await expect(keep).toBeEnabled();
  await expect(capacityBox(page)).toHaveValue("60");
  expect(api.join()).toHaveLength(1);
  await keep.click();
  await expect.poll(() => api.join().length).toBe(2);
  expect(api.join()[1]).toMatchObject({ capacity: 60, version: 4 });
  await expect.poll(() => api.st.join.capacity).toBe(60);
});

test("class settings review: sửa tiếp ngưỡng đang PUT, 409 nạp bản mới nhưng không gửi lại ngưỡng", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "settings") });
  const threshold = page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
  await threshold.fill("0.65");
  await expect.poll(() => api.settings().length).toBe(1);
  await threshold.fill("0.75");
  api.st.version = 8;
  api.st.cfg.escalation_threshold = "0.90";
  g.open();
  await expect(page.getByText(STALE_MSG)).toBeVisible();
  await expect(threshold).toHaveValue("0.9");
  await page.waitForTimeout(450);
  expect(api.settings()).toEqual([{ escalation_threshold: "0.65", version: 3 }]);
  expect(api.st.cfg.escalation_threshold).toBe("0.90");
});

test("class settings review: 409 rồi GET lỗi giữ nháp, chặn rời; Thử lại chỉ GET", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "settings") });
  const threshold = page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
  await threshold.fill("0.65");
  await expect.poll(() => api.settings().length).toBe(1);
  const today = page.getByRole("link", { name: "Hôm nay", exact: true });
  await today.click();
  await threshold.fill("0.75");
  api.st.version = 8;
  api.st.cfg.escalation_threshold = "0.90";
  let reads = 0;
  await page.route(`**/api/v1/courses/${C1}`, (r) => ++reads === 1
    ? fulfill(r, 500, apiErr("INTERNAL_ERROR"))
    : r.fallback());
  g.open();
  await expect(failedRow(page)).toBeVisible();
  await expect(page.getByText(STALE_MSG)).toHaveCount(0);
  await expect(threshold).toHaveValue("0.75");
  await today.click();
  await expect(page).toHaveURL(/\/class\/settings$/);
  await expect(threshold).toHaveValue("0.75");
  expect(reads).toBe(1);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText(STALE_MSG)).toBeVisible();
  await expect(threshold).toHaveValue("0.9");
  expect(reads).toBe(2);
  expect(api.settings()).toEqual([{ escalation_threshold: "0.65", version: 3 }]);
  await today.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
});

test("class settings review: 409 có sinh viên khoá đúng công tắc, không gửi lại dù vừa sửa; dòng cùng lô vẫn lưu", async ({ page }) => {
  const g = gate();
  const reject = gate();
  const api = await openCourse(page, "TEACHER", {
    hook: async (lane, n, body) => {
      if (lane === "join") await g.wait;
      if (lane === "settings" && body.allow_study_time_opt_out !== undefined) {
        if (n === 1) await reject.wait;
        return { status: 409, body: apiErr("COURSE_HAS_STUDENTS") };
      }
    },
  });
  await approval(page).click();
  await expect.poll(() => api.join().length).toBe(1);
  await studyTime(page).click();
  await page.getByRole("slider", { name: "Vắng nhiều từ" }).fill("5");
  await page.waitForTimeout(450);
  g.open();
  await expect.poll(() => api.settings().length).toBe(1);
  expect(api.settings()[0]).toEqual({ allow_study_time_opt_out: true, risk: { absent_alert: 5 }, version: 4 });
  await studyTime(page).click();
  reject.open();
  await expect(page.getByRole("alert").filter({ hasText: "Lớp đã có sinh viên" })).toHaveCount(1);
  await expect(studyTime(page)).toBeDisabled();
  await expect(studyTime(page)).not.toBeChecked();
  await expect.poll(() => api.st.cfg.risk.absent_alert).toBe(5);
  expect(api.settings()).toEqual([
    { allow_study_time_opt_out: true, risk: { absent_alert: 5 }, version: 4 },
    { risk: { absent_alert: 5 }, version: 4 },
  ]);
});

for (const lane of ["join", "settings"] as const) {
  test(`class settings review: một trường 422 trong lô ${lane}, dòng còn lại chờ sửa rồi lưu cùng`, async ({ page }) => {
    const g = gate();
    const join = lane === "join";
    const message = join ? "Sĩ số không được nhỏ hơn số sinh viên đang học." : "Mạng không hợp lệ: khong-hop-le.";
    const api = await openCourse(page, "TEACHER", {
      attendance: { self_checkin: true },
      hook: async (dest, n) => {
        if (dest !== lane) await g.wait;
        else if (n === 1) return { status: 422, body: apiErr("VALIDATION_FAILED", [{ field: join ? "capacity" : "attendance.campus_cidrs", code: "INVALID", message }]) };
      },
    });
    const invalidBox = join ? capacityBox(page) : page.getByLabel("Mạng trường");
    const other = join ? domainBox(page) : page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
    const wrong = join ? "3" : "khong-hop-le";
    const fixed = join ? "40" : "10.0.0.0/8";
    const valid = join ? "ptit.edu.vn" : "0.65";
    await (join ? studyTime(page) : approval(page)).click();
    await expect.poll(() => api.log.puts.length).toBe(1);
    await invalidBox.fill(wrong);
    await invalidBox.blur();
    await other.fill(valid);
    if (join) await other.blur();
    else await page.waitForTimeout(450);
    g.open();
    await expect(page.getByRole("alert").filter({ hasText: message })).toHaveCount(1);
    await expect(invalidBox).toHaveValue(wrong);
    await expect(other).toHaveValue(valid);
    await expect(other).not.toHaveAttribute("aria-invalid", "true");
    expect(api.log.puts).toHaveLength(2);
    await invalidBox.fill(fixed);
    await invalidBox.blur();
    await expect.poll(() => api.st.version).toBe(5);
    const sent = join ? api.join() : api.settings();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject(join
      ? { capacity: 40, allowed_email_domain: valid, version: 4 }
      : { attendance: { campus_cidrs: [fixed] }, escalation_threshold: valid, version: 4 });
    await expect(page.getByText(message)).toHaveCount(0);
    await page.reload();
    await expect(invalidBox).toHaveValue(fixed);
    await expect(other).toHaveValue(valid);
  });
}

test("class settings review: 422 không chỉ trường vẫn báo lỗi; không tự gửi lại lô", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", {
    hook: async (lane) => {
      if (lane === "join") return { status: 422, body: apiErr("VALIDATION_FAILED") };
      await g.wait;
    },
  });
  await studyTime(page).click();
  await expect.poll(() => api.settings().length).toBe(1);
  await capacityBox(page).fill("40");
  await capacityBox(page).blur();
  await domainBox(page).fill("ptit.edu.vn");
  await domainBox(page).blur();
  g.open();
  await expect(capacityBox(page)).toHaveAttribute("aria-invalid", "true");
  await expect(domainBox(page)).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("main").getByRole("alert")).toHaveText(["Một số thông tin chưa hợp lệ. Kiểm tra các ô được đánh dấu."]);
  await expect(domainBox(page)).toHaveValue("ptit.edu.vn");
  expect(api.join()).toHaveLength(1);
  expect(api.st.join).toMatchObject({ capacity: null, allowed_email_domain: null });
});

test("class settings review: không ẩn bán kính sai hoặc CIDR lỗi; sửa được rồi tắt", async ({ page }) => {
  const api = await openCourse(page, "TEACHER", {
    attendance: { self_checkin: true, geofence: { lat: 21.005, lng: 105.843, radius_m: 150 } },
    hook: (_lane, _n, body) => ((body.attendance as Json | undefined)?.campus_cidrs as string[] | undefined)?.includes("sai")
      ? { status: 422, body: apiErr("VALIDATION_FAILED", [{ field: "attendance.campus_cidrs", code: "CIDR", message: "Mạng không hợp lệ: sai." }]) }
      : undefined,
  });
  const radius = page.getByLabel("Bán kính (m)");
  const cidrs = page.getByLabel("Mạng trường");
  const geo = page.getByRole("switch", { name: "Vị trí", exact: true });
  const on = page.getByRole("switch", { name: "Điểm danh bằng mã", exact: true });
  await radius.fill("1");
  await expect(geo).toBeDisabled();
  await geo.click({ force: true });
  await expect(radius).toHaveValue("1");
  expect(api.settings()).toHaveLength(0);
  await radius.fill("100");
  await radius.blur();
  await expect(geo).toBeEnabled();
  await geo.click();
  await expect(radius).toHaveCount(0);
  await cidrs.fill("sai");
  await cidrs.blur();
  await expect(page.getByText("Mạng không hợp lệ: sai.")).toBeVisible();
  await expect(on).toBeDisabled();
  await on.click({ force: true });
  await expect(cidrs).toHaveValue("sai");
  await cidrs.fill("10.0.0.0/8");
  await cidrs.blur();
  await expect(on).toBeEnabled();
  await on.click();
  await expect(cidrs).toHaveCount(0);
  await expect.poll(() => api.st.cfg.attendance.self_checkin).toBe(false);
});

test("class settings review: Vị trí chưa xác nhận thì chưa nhập bán kính", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.005, longitude: 105.843 });
  const g = gate();
  const api = await openCourse(page, "TEACHER", { attendance: { self_checkin: true }, hook: holdFirst(g, "settings") });
  const radius = page.getByLabel("Bán kính (m)");
  await page.getByRole("switch", { name: "Vị trí", exact: true }).click();
  await expect.poll(() => api.settings().length).toBe(1);
  await expect(radius).toBeDisabled();
  api.st.version = 8;
  g.open();
  await expect(page.getByText(STALE_MSG)).toBeVisible();
  await expect(radius).toHaveCount(0);
  expect(api.settings()).toHaveLength(1);
});

for (const resolve of ["chọn lại", "bỏ nháp"] as const) {
  test(`class settings review: vị trí bị gỡ giữ bán kính và chỉ gửi dòng còn hợp lệ; ${resolve}`, async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 21.006, longitude: 105.844 });
    const g = gate();
    const api = await openCourse(page, "TEACHER", {
      attendance: { self_checkin: true, geofence: { lat: 21.005, lng: 105.843, radius_m: 150 } },
      hook: holdFirst(g, "settings"),
    });
    const threshold = page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
    const absent = page.getByRole("slider", { name: "Vắng nhiều từ" });
    const radius = page.getByLabel("Bán kính (m)");
    await threshold.fill("0.65");
    await expect.poll(() => api.settings().length).toBe(1);
    await radius.fill("200");
    await radius.blur();
    await absent.fill("5");
    api.st.version = 8;
    delete api.st.cfg.attendance.geofence;
    g.open();
    await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toBeVisible();
    await expect(radius).toHaveValue("200");
    await expect(radius).toBeDisabled();
    await expect.poll(() => api.st.cfg.risk.absent_alert).toBe(5);
    expect(api.settings()).toEqual([{ escalation_threshold: "0.65", version: 3 }, { risk: { absent_alert: 5 }, version: 8 }]);

    const today = page.getByRole("link", { name: "Hôm nay", exact: true });
    await today.click();
    await expect(page).toHaveURL(/\/class\/settings$/);
    await expect(radius).toHaveValue("200");
    if (resolve === "bỏ nháp") {
      await page.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
      await expect(radius).toHaveCount(0);
      expect(api.settings()).toHaveLength(2);
    } else {
      await page.getByRole("switch", { name: "Vị trí", exact: true }).click();
      await expect(radius).toBeEnabled();
      await expect(radius).toHaveValue("200");
      expect(api.settings()[2]).toMatchObject({ version: 9, attendance: { geofence: { lat: 21.006, lng: 105.844, radius_m: 150 } } });
      const keep = page.getByRole("button", { name: "Giữ bán kính", exact: true });
      const discard = page.getByRole("button", { name: "Bỏ thay đổi", exact: true });
      await expect(keep).toBeEnabled();
      await expect(discard).toBeEnabled();
      await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toHaveCount(0);
      await expect(keep.locator("../..").getByText("Đã lưu", { exact: true })).toHaveCount(0);
      const [a, b] = await Promise.all([keep.boundingBox(), discard.boundingBox()]);
      expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
      expect(api.settings()).toHaveLength(3);
      await keep.click();
      await expect.poll(() => api.st.cfg.attendance.geofence).toEqual({ lat: 21.006, lng: 105.844, radius_m: 200 });
      expect(api.settings()[3]).toMatchObject({ version: 10, attendance: { geofence: { lat: 21.006, lng: 105.844, radius_m: 200 } } });
      await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toHaveCount(0);
    }
    await today.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  });
}

for (const coord of ["lat", "lng"] as const) {
  test(`class settings review: 409 dòng khác không ghép bán kính cùng số nhưng khác ${coord}`, async ({ page }) => {
    const original = { lat: 21.005, lng: 105.843, radius_m: 150 };
    const g = gate();
    const api = await openCourse(page, "TEACHER", { attendance: { self_checkin: true, geofence: original }, hook: holdFirst(g, "settings") });
    const radius = page.getByLabel("Bán kính (m)");
    await page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" }).fill("0.65");
    await expect.poll(() => api.settings().length).toBe(1);
    await radius.fill("200");
    await radius.blur();
    api.st.version = 8;
    api.st.cfg.attendance.geofence = { ...original, [coord]: original[coord] + 1 };
    g.open();
    await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toBeVisible();
    await expect(radius).toBeDisabled();
    await expect(radius).toHaveValue("200");
    await expect(page.getByRole("button", { name: "Giữ bán kính" })).toHaveCount(0);
    expect(api.settings()).toEqual([{ version: 3, escalation_threshold: "0.65" }]);
    await page.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
    await expect(radius).toHaveValue("150");
  });
}

async function refreshPolicy(page: Page) {
  const refreshed = page.waitForResponse((r) => r.url().endsWith(`/courses/${C1}`) && r.request().method() === "GET");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await refreshed;
}

for (const during of ["debounce", "put"] as const) {
  test(`class settings review: đổi tọa độ khi bán kính đang ${during} giữ nháp, không tự PUT`, async ({ page }) => {
    if (during === "debounce") await page.clock.install();
    const g = gate();
    const api = await openCourse(page, "TEACHER", {
      attendance: { self_checkin: true, geofence: { lat: 21.005, lng: 105.843, radius_m: 150 } },
      hook: holdFirst(g, "settings"),
    });
    const radius = page.getByLabel("Bán kính (m)");
    await expect(radius).toBeEnabled();
    if (during === "debounce") await page.clock.pauseAt(new Date(Date.now() + 30_000));
    try {
      await radius.fill("200");
      if (during === "put") {
        await radius.blur();
        await expect.poll(() => api.settings().length).toBe(1);
      }
      api.st.version = 8;
      api.st.cfg.attendance.geofence = { lat: 22.005, lng: 105.843, radius_m: 150 };
      await refreshPolicy(page);
      g.open();
      if (during === "debounce") await page.clock.runFor(810);
      await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toBeVisible();
      await expect(radius).toHaveValue("200");
      await expect(radius).toBeDisabled();
      await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
      await expect(page).toHaveURL(/\/class\/settings$/);
      expect(api.settings()).toHaveLength(during === "put" ? 1 : 0);
      expect((api.st.cfg.attendance.geofence as Json).radius_m).toBe(150);
    } finally { g.open(); }
  });
}

for (const response of [200, 409, 500] as const) {
  test(`class settings review: GET tọa độ người khác không phải ACK của mình, ${response} về muộn`, async ({ page, context }) => {
    const old = { lat: 21.005, lng: 105.843, radius_m: 150 };
    const chosen = { lat: 22.005, lng: 105.844, radius_m: 150 };
    const external = { ...chosen, lng: 106.844 };
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: chosen.lat, longitude: chosen.lng });
    const first = gate();
    const location = gate();
    const api = await openCourse(page, "TEACHER", {
      attendance: { self_checkin: true, geofence: old },
      hook: async (_lane, n, payload) => {
        if (n === 1) await first.wait;
        if (n !== 2) return;
        await location.wait;
        if (response === 409) return; // máy chủ thật sánh version rồi trả bản hiện hành
        if (response === 500) return { status: 500, body: apiErr("INTERNAL_ERROR") };
        return { status: 200, body: { settings: { version: 9, escalation_threshold: "0.80", risk: RISK0 }, attendance: payload.attendance } };
      },
    });
    const radius = page.getByLabel("Bán kính (m)");
    const discard = page.getByRole("button", { name: "Bỏ thay đổi", exact: true });
    const keep = page.getByRole("button", { name: "Giữ bán kính", exact: true });
    try {
      await page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" }).fill("0.65");
      await expect.poll(() => api.settings().length).toBe(1);
      await radius.fill("200");
      await radius.blur();
      api.st.version = 8;
      delete api.st.cfg.attendance.geofence;
      first.open();
      await expect(discard).toBeVisible();
      await page.getByRole("switch", { name: "Vị trí", exact: true }).click();
      await expect.poll(() => api.settings().length).toBe(2);
      expect(api.settings()[1]).toMatchObject({ version: 8, attendance: { geofence: chosen } });
      api.st.version = 10;
      api.st.cfg.attendance.geofence = external;
      api.st.cfg.escalation_threshold = "0.85";
      await refreshPolicy(page);
      await expect(page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" })).toHaveValue("0.85");
      await expect(radius).toBeDisabled();
      await expect(keep).toHaveCount(0);
      await expect(discard).toBeEnabled();
      await expect(page.getByText("Chọn vị trí trước khi lưu bán kính.")).toHaveCount(0);
      if (response === 200) {
        await discard.click(); // không cho ACK cũ hồi nháp đã bỏ
        await expect(radius).toBeDisabled();
      }
      location.open();
      await expect.poll(() => api.log.running).toBe(0);
      await expect(page.getByText("22,0050 · 106,8440")).toBeVisible();
      await expect(keep).toHaveCount(0);
      await expect(radius).toHaveValue(response === 200 ? "150" : "200");
      expect(api.settings()).toHaveLength(2);
      if (response !== 200) {
        await expect(radius).toBeDisabled();
        await discard.click();
        await expect(radius).toHaveValue("150");
      }
      if (response === 500) {
        await expect(radius).toBeDisabled(); // còn lỗi vị trí chưa xử lý
      } else {
        await expect(radius).toBeEnabled();
        await radius.fill("201");
        await radius.blur();
        await expect.poll(() => api.settings().length).toBe(3);
        expect(api.settings()[2]).toMatchObject({ version: 10, attendance: { geofence: { ...external, radius_m: 201 } } });
      }
    } finally { first.open(); location.open(); }
  });
}

test("class settings review: không gộp đổi vị trí với bán kính đang gửi, cả hai chiều", async ({ page, context }) => {
  const first = gate();
  const second = gate();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 22.005, longitude: 106.844 });
  const api = await openCourse(page, "TEACHER", {
    attendance: { self_checkin: true, geofence: { lat: 21.005, lng: 105.843, radius_m: 150 } },
    hook: async (_lane, n) => {
      if (n === 1) await first.wait;
      if (n === 2) await second.wait;
      return undefined;
    },
  });
  const locate = page.getByRole("button", { name: "Dùng vị trí hiện tại", exact: true });
  const radius = page.getByLabel("Bán kính (m)");
  try {
    await radius.fill("200");
    await radius.blur();
    await expect.poll(() => api.settings().length).toBe(1);
    await expect(locate).toBeDisabled();
    first.open();
    await expect(locate).toBeEnabled();
    await locate.click();
    await expect.poll(() => api.settings().length).toBe(2);
    await expect(radius).toBeDisabled();
    second.open();
    await expect(radius).toBeEnabled();
    expect(api.settings()).toMatchObject([
      { version: 3, attendance: { geofence: { lat: 21.005, lng: 105.843, radius_m: 200 } } },
      { version: 4, attendance: { geofence: { lat: 22.005, lng: 106.844, radius_m: 200 } } },
    ]);
    const external = { lat: 23.005, lng: 106.844, radius_m: 150 };
    api.st.version = 8;
    api.st.cfg.attendance.geofence = external;
    await refreshPolicy(page);
    await expect(page.getByText("23,0050 · 106,8440")).toBeVisible();
    await expect(radius).toBeEnabled();
    await expect(radius).toHaveValue("150");
    await expect(page.getByRole("button", { name: "Giữ bán kính" })).toHaveCount(0);
    await radius.fill("201");
    await radius.blur();
    await expect.poll(() => api.settings().length).toBe(3);
    expect(api.settings()[2]).toMatchObject({ version: 8, attendance: { geofence: { ...external, radius_m: 201 } } });
  } finally { first.open(); second.open(); }
});

// --- Rời màn / đổi lớp khi còn thay đổi chưa ghi (S07-5) ---

for (const how of ["route", "course"] as const) {
  const away = async (page: Page) => {
    if (how === "route") await page.locator('a[href="/"]:visible').filter({ hasText: "Hôm nay" }).first().click();
    else await (await options(page)).getByRole("menuitem", { name: /761987 · An ninh mạng/ }).click();
  };
  const stays = (page: Page) => (how === "route" ? expect.poll(() => new URL(page.url()).pathname).toBe("/class/settings") : expect(picker(page)).toContainText("761988"));
  const left = (page: Page) => (how === "route" ? expect.poll(() => new URL(page.url()).pathname).toBe("/") : expect(picker(page)).toContainText("761987"));
  const where = how === "route" ? "đổi màn" : "đổi lớp";

  for (const first of ["join", "settings"] as const) {
    test(`class settings review ${where}: nháp phát sinh sau flush (${first}) huỷ lượt chuyển cũ dù đã lưu xong`, async ({ page }) => {
      await page.clock.install();
      const g = gate();
      const api = await openCourse(page, "TEACHER", { items: TWO, attendance: { self_checkin: true }, hook: holdFirst(g, first) });
      const late = first === "join" ? page.getByLabel("Chu kỳ mã (giây)") : capacityBox(page);
      await expect(late).toBeEnabled();
      await page.clock.pauseAt(new Date(Date.now() + 2000));
      await (first === "join" ? approval(page) : studyTime(page)).click();
      await expect.poll(() => api.log.puts.length).toBe(1);
      await away(page);
      await late.fill("25");
      expect(api.log.puts).toHaveLength(1);
      g.open();
      await expect(page.getByRole("status").filter({ hasText: "Đã lưu" })).toBeVisible();
      await stays(page);
      await expect(late).toHaveValue("25");
      await page.clock.runFor(801);
      await expect.poll(() => api.log.puts.length).toBe(2);
      await expect.poll(() => api.st.version).toBe(5);
      await stays(page);
      expect(api.second.log.puts).toEqual([]);
      expect(api.log.puts[1]).toMatchObject(first === "join"
        ? { lane: "settings", body: { version: 4, attendance: { rotate_seconds: 25 } } }
        : { lane: "join", body: { version: 4, capacity: 25 } });
      await away(page);
      await left(page);
    });
  }

  test(`class settings ${where}: nháp hợp lệ chưa hết mốc → ghi vào lớp cũ xong mới đi`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { items: TWO, hook: holdFirst(g) });
    await page.getByRole("slider", { name: "Vắng nhiều từ" }).fill("5"); // thanh trượt: rời ô không tự lưu, chỉ chặn điều hướng mới ép ghi
    await away(page);
    await expect.poll(() => api.settings().length).toBe(1);
    expect(api.settings()[0]).toMatchObject({ risk: { absent_alert: 5 }, version: 3 });
    await page.waitForTimeout(500);
    await stays(page); // PUT còn chạy: chưa đi
    g.open();
    await left(page);
    expect(api.st.cfg.risk.absent_alert).toBe(5);
    expect(api.second.log.puts).toEqual([]);
  });

  test(`class settings ${where}: ghi lỗi 500 → ở lại, báo tại dòng, không đi`, async ({ page }) => {
    const api = await openCourse(page, "TEACHER", { items: TWO, hook: () => ({ status: 500, body: apiErr("INTERNAL_ERROR") }) });
    await page.getByRole("slider", { name: "Vắng nhiều từ" }).fill("5");
    await away(page);
    await expect(failedRow(page)).toBeVisible();
    await page.waitForTimeout(500);
    await stays(page);
    expect(api.settings()).toHaveLength(1);
    expect(api.second.log.puts).toEqual([]);
  });

  test(`class settings ${where}: nháp sai «abc» → ở lại, giữ chữ, báo tại dòng, không gửi gì`, async ({ page }) => {
    const api = await openCourse(page, "TEACHER", { items: TWO });
    await capacityBox(page).fill("abc");
    await away(page);
    await expect(page.getByText(CAP_MSG)).toBeVisible();
    await expect(capacityBox(page)).toHaveValue("abc");
    await page.waitForTimeout(500);
    await stays(page);
    expect(api.log.puts).toEqual([]);
    expect(api.second.log.puts).toEqual([]);
  });
}

test("class settings review: sửa thêm khiến ý định rời hết hiệu lực ngay cả khi cả hai PUT đã lưu", async ({ page }) => {
  const first = gate();
  const second = gate();
  const api = await openCourse(page, "TEACHER", { items: TWO, hook: async (lane, n) => {
    if (lane === "join") await (n === 1 ? first.wait : second.wait);
    return undefined;
  } });
  await approval(page).click();
  await expect.poll(() => api.join().length).toBe(1);
  const switchCourse = async () => (await options(page)).getByRole("menuitem", { name: /761987 · An ninh mạng/ }).click();
  await switchCourse();
  await capacityBox(page).fill("45");
  await capacityBox(page).blur();
  first.open();
  await expect.poll(() => api.join().length).toBe(2);
  await expect(picker(page)).toContainText("761988");
  second.open();
  await expect.poll(() => api.st.join.capacity).toBe(45);
  await expect(capacityBox(page)).toHaveValue("45");
  await expect(picker(page)).toContainText("761988");
  expect(api.second.log.puts).toEqual([]);
  await switchCourse();
  await expect(picker(page)).toContainText("761987");
});

for (const how of ["AppShell", "Palette"] as const) {
  test(`class settings review: ${how} giữ màn nếu nhập sai sau khi yêu cầu rời; thử lại thì đi`, async ({ page }) => {
    const g = gate();
    const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "settings") });
    const today = async () => {
      if (how === "AppShell") await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
      else {
        await page.getByRole("button", { name: /Tìm nhanh hoặc đi đến/ }).click();
        const query = page.getByRole("combobox", { name: "Tìm nhanh hoặc đi đến" });
        await query.fill("Hôm nay");
        await expect(page.getByRole("option", { name: "Hôm nay" })).toBeVisible();
        await query.press("Enter");
        await expect(query).toBeHidden();
      }
    };
    await studyTime(page).click();
    await expect.poll(() => api.settings().length).toBe(1);
    await today();
    await capacityBox(page).fill("abc");
    g.open();
    await expect(page.getByText(CAP_MSG)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Đã lưu" })).toBeVisible();
    await expect(capacityBox(page)).toHaveValue("abc");
    await expect(page).toHaveURL(/\/class\/settings$/);
    expect(api.join()).toEqual([]);
    await capacityBox(page).fill("45");
    await today();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    expect(api.join()).toHaveLength(1);
    expect(api.st.join.capacity).toBe(45);
  });
}

test("class settings tải lại: còn thay đổi chưa ghi → hộp xác nhận; chọn ở lại, đợi hết hàng, GET khớp; ghi xong thì không hỏi (S07-5)", async ({ page }) => {
  const g = gate();
  const api = await openCourse(page, "TEACHER", { hook: holdFirst(g, "join") });
  const asked: string[] = [];
  page.on("dialog", (d) => { asked.push(d.type()); void d.dismiss(); });
  await domainBox(page).click(); // Chrome chỉ hỏi khi trang đã có tương tác của người dùng
  await domainBox(page).fill("truong.edu.vn");
  const reload = page.reload({ timeout: 2_000 }).catch(() => undefined); // chọn «ở lại»: lần tải lại bị huỷ
  await expect.poll(() => asked).toEqual(["beforeunload"]);
  await reload;
  await expect(domainBox(page)).toHaveValue("truong.edu.vn");
  g.open();
  await expect.poll(() => api.st.join.allowed_email_domain).toBe("truong.edu.vn");
  await expect(page.getByRole("status").filter({ hasText: "Đã lưu" })).toBeVisible();
  await page.reload();
  expect(asked).toEqual(["beforeunload"]);
  await expect(domainBox(page)).toHaveValue("truong.edu.vn");
});

// --- Bố cục và quyền (S07-6, S07-12) ---

test("class settings: mép phải điều khiển của mọi dòng trùng nhau, sai ≤ 1 px (S07-6)", async ({ page }) => {
  await openCourse(page, "TEACHER");
  const rights = await page.evaluate(() => [...document.querySelectorAll<HTMLLabelElement>("main label[for]")].flatMap((label) => {
    const el = document.getElementById(label.htmlFor);
    const control = el && [...(label.parentElement?.children ?? [])].find((c) => c.contains(el)); // phần điều khiển của dòng: điều khiển, nút phụ, giá trị
    if (!control) return [];
    const edges = [...control.querySelectorAll("*")].filter((n) => !n.closest("[role=tooltip]")).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.right);
    return edges.length ? [Math.max(...edges)] : [];
  }));
  expect(rights.length).toBeGreaterThanOrEqual(10);
  expect(Math.max(...rights) - Math.min(...rights)).toBeLessThanOrEqual(1);
});

test("class settings: tooltip duyệt không làm tràn trang ở 1440, 390, 375 px (S07-6)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng");
  await openCourse(page, "TEACHER");
  const tip = page.getByRole("tooltip").filter({ hasText: "Sinh viên vào bằng mã sẽ chờ bạn duyệt." });
  for (const width of [1440, 390, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await approval(page).focus();
    await expect(tip).toHaveCSS("opacity", "1");
    const bounds = await tip.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await approval(page).blur();
  }
});

test("class settings TA: mọi điều khiển khoá, 0 PUT ở cả hai địa chỉ, «Chỉ giảng viên được thay đổi.» một lần, tooltip còn (S07-12)", async ({ page }) => {
  const api = await openCourse(page, "TA");
  await expect(page.getByText("Chỉ giảng viên được thay đổi.")).toHaveCount(1);
  const open = await page.locator("main input:visible, main textarea:visible, main [role=switch]:visible").evaluateAll((els) => els.filter((e) => !(e as HTMLInputElement).disabled && e.getAttribute("aria-disabled") !== "true").map((e) => e.id));
  expect(open).toEqual([]);
  await approval(page).click({ force: true });
  await studyTime(page).click({ force: true });
  await expect(approval(page)).toHaveAccessibleDescription(/Sinh viên vào bằng mã sẽ chờ bạn duyệt\./);
  await page.waitForTimeout(1_000);
  expect(api.log.puts).toEqual([]);
});

test("class settings page: TA thấy mã nhưng chỉ đọc; sinh viên bị chặn và không gọi join-code", async ({ page }) => {
  await openSettings(page, "TA");
  await expect(page.locator("[data-part=join-code]")).toHaveText("AN7K2MQ");
  await expect(page.getByRole("button", { name: "Tạo lại mã" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lưu cài đặt" })).toHaveCount(0);
  await expect(page.getByText("Chỉ giảng viên được thay đổi.")).toBeVisible();
  await expect(page.getByLabel("Giới hạn sĩ số")).toBeDisabled();
});

/** Chi tiết lớp + `PUT /settings` cho thanh trượt ngưỡng; `server` là trạng thái máy chủ (đổi được giữa chừng để giả xung đột). */
function thresholdApi(page: Page, server: { threshold: string; version: number }, put: (b: Json) => { status: number; body: unknown } | null = () => null) {
  const log = { put: [] as Json[] };
  return {
    log,
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}`, (r) => fulfill(r, 200, { id: C1, class_code: "761988", settings: { escalation_threshold: server.threshold, version: server.version } }));
      await page.route(`**/api/v1/courses/${C1}/settings`, (r) => {
        const b = JSON.parse(r.request().postData() ?? "{}") as Json;
        log.put.push(b);
        const forced = put(b);
        if (forced) return fulfill(r, forced.status, forced.body);
        server.threshold = b.escalation_threshold as string;
        server.version += 1;
        return fulfill(r, 200, { id: C1, settings: { escalation_threshold: server.threshold, version: server.version } });
      });
    },
  };
}

test("threshold slider: kéo đổi giá trị ngay (dấu phẩy), lưu một lần sau khi dừng; 409 nạp lại giá trị của máy chủ", async ({ page }) => {
  const server = { threshold: "0.80", version: 3 };
  let n = 0;
  const api = thresholdApi(page, server, () => {
    n++;
    if (n < 2) return null;
    server.threshold = "0.70"; // người khác vừa đổi
    server.version = 6;
    return { status: 409, body: apiErr("VERSION_CONFLICT", { current_version: 6, current: { escalation_threshold: "0.70", version: 6 } }) };
  });
  await openSettings(page, "TEACHER", { before: api.before });
  const slider = page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" });
  await expect(slider).toBeVisible();
  await expect(page.getByText("Ít chuyển", { exact: true })).toBeVisible();
  await expect(page.getByText("Chuyển nhiều", { exact: true })).toBeVisible();
  await expect(page.locator("[data-part=threshold-value]")).toHaveText("80 %");
  await slider.fill("0.65");
  await expect(page.locator("[data-part=threshold-value]")).toHaveText("65 %"); // lạc quan: chưa đợi máy chủ
  await expect.poll(() => api.log.put.length).toBe(1);
  expect(api.log.put[0]).toEqual({ escalation_threshold: "0.65", version: 3 });
  await slider.fill("0.9");
  await expect.poll(() => api.log.put.length).toBe(2);
  expect(api.log.put[1]).toEqual({ escalation_threshold: "0.90", version: 4 });
  await expect(page.getByText("Vừa có người đổi. Đã nạp lại giá trị mới.")).toBeVisible();
  await expect(page.locator("[data-part=threshold-value]")).toHaveText("70 %"); // hoàn về giá trị thật
});

test("threshold slider: TA chỉ xem, không gửi PUT", async ({ page }) => {
  const api = thresholdApi(page, { threshold: "0.60", version: 1 });
  await openSettings(page, "TA", { before: api.before });
  await expect(page.getByRole("slider", { name: "Ngưỡng chuyển cho giảng viên" })).toBeDisabled();
  await expect(page.locator("[data-part=threshold-value]")).toHaveText("60 %");
  expect(api.log.put).toEqual([]);
});

test("class settings page: sinh viên → màn chặn quyền, 0 yêu cầu tới join-code", async ({ page }) => {
  await login(page, "STUDENT", [item(C1, "761988", "STUDENT")]);
  const hits: string[] = [];
  await page.route("**/api/v1/courses/**", (r) => { hits.push(r.request().url()); return fulfill(r, 403, apiErr("FORBIDDEN")); });
  await page.goto("/class/settings");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
  expect(hits).toEqual([]);
});

// --- /class/members ---

type Mem = { user_id: string; full_name: string; email: string; student_code: string; role_in_course: string; status: string; joined_via: string; warning: string | null; status_changed_at: string };
const mem = (id: string, name: string, status = "ACTIVE", over: Partial<Mem> = {}): Mem => ({
  user_id: id, full_name: name, email: `${id}@sv.example`, student_code: `B20DC${id.replace(/\D/g, "").padStart(5, "0")}`, role_in_course: "STUDENT", status, joined_via: "CODE", warning: null, status_changed_at: "2026-10-03T02:00:00Z", ...over,
});

async function openMembers(page: Page, role: "TEACHER" | "TA", rows: Mem[], url = "/class/members") {
  await login(page, role, [item(C1, "761988", role)]);
  const state = { rows, ops: [] as string[], bodies: [] as Json[] };
  await page.route(`**/api/v1/courses/${C1}/members**`, (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const parts = u.pathname.split("/").filter(Boolean); // api v1 courses id members [uid [op]]
    const uid = parts[5];
    if (req.method() === "GET" && !uid) {
      const st = u.searchParams.get("status"), ro = u.searchParams.get("role"), q = (u.searchParams.get("q") ?? "").toLowerCase();
      const items = state.rows.filter((m) => (!st || m.status === st) && (!ro || m.role_in_course === ro) && (!q || m.full_name.toLowerCase().includes(q)));
      const students = state.rows.filter((m) => m.role_in_course === "STUDENT");
      return fulfill(r, 200, { items, next_cursor: null, counts: { active: students.filter((m) => m.status === "ACTIVE").length, pending: students.filter((m) => m.status === "PENDING").length } });
    }
    const op = req.method() === "DELETE" ? "delete" : (parts[6] ?? "");
    state.ops.push(`${op} ${uid}`);
    state.bodies.push(JSON.parse(req.postData() || "{}") as Json);
    const to = op === "approve" || op === "undo" ? (op === "approve" ? "ACTIVE" : "PENDING") : "REMOVED";
    state.rows = state.rows.map((m) => (m.user_id === uid ? { ...m, status: to } : m));
    return fulfill(r, 200, { user_id: uid, status: to, previous_status: null, warning: null });
  });
  await page.route(`**/api/v1/courses/${C1}/assistant-candidates**`, (r) => fulfill(r, 200, { items: [{ id: "ta9", full_name: "Lê Trợ Giảng", email: "ta9@x.test" }] }));
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Thành viên lớp", level: 1 })).toBeVisible();
  return state;
}

test("S10-20: cột Vào lớp theo tập thành viên đã tải, không theo phản hồi trang cũ", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "kiểm trực tiếp ô của bảng");
  await login(page, "TEACHER", [item(C1, "761988", "TEACHER")]);
  const roster = mem("s1", "Sinh Viên Danh Sách", "ACTIVE", { joined_via: "ROSTER" });
  const mixed = [mem("s2", "Sinh Viên Qua Mã"), mem("s3", "Sinh Viên Được Gán", "ACTIVE", { joined_via: "ADMIN" })];
  const pending = mem("p1", "Hồ Sơ Chờ", "PENDING", { joined_via: "ROSTER" });
  const requests: string[] = [];
  const cursors: string[] = [];
  let release!: () => void;
  const hold = new Promise<void>((ok) => { release = ok; });
  await page.route(`**/api/v1/courses/${C1}/members**`, async (r) => {
    const p = new URL(r.request().url()).searchParams;
    const counts = { active: 3, pending: 1 };
    if (p.get("limit") === "1") return fulfill(r, 200, { items: [roster], next_cursor: null, counts });
    const cursor = p.get("cursor");
    requests.push([p.get("status"), p.get("role"), cursor].join("/"));
    if (cursor) {
      cursors.push(cursor);
      if (cursors.length === 1) await hold;
      return fulfill(r, 200, { items: mixed, next_cursor: null, counts }).catch(() => undefined);
    }
    const isPending = p.get("status") === "PENDING";
    return fulfill(r, 200, { items: [isPending ? pending : roster], next_cursor: isPending || p.get("role") ? null : "mixed", counts });
  });
  await page.goto("/class/members");
  const table = page.getByRole("table", { name: "Thành viên lớp", exact: true });
  const via = page.getByRole("columnheader", { name: "Vào lớp", exact: true });
  const more = page.getByRole("button", { name: "Tải thêm", exact: true });
  await expect(table.getByText(roster.full_name)).toBeVisible();
  await expect(via).toHaveCount(0);
  expect(requests).toEqual(["ACTIVE//"]);
  await more.click();
  await expect.poll(() => cursors).toEqual(["mixed"]);
  await page.getByRole("radio", { name: "Sinh viên", exact: true }).click();
  await expect(table.getByText(roster.full_name)).toBeVisible();
  await expect(more).toHaveCount(0);
  release();
  await expect(via).toHaveCount(0);
  await expect(table.getByText(mixed[0].full_name)).toHaveCount(0);

  await page.getByRole("radio", { name: "Tất cả", exact: true }).click();
  await more.click();
  await expect(via).toHaveCount(1);
  await expect(table.getByRole("row").filter({ hasText: roster.full_name }).getByRole("cell").nth(2)).toBeEmpty();
  await expect(table.getByRole("row").filter({ hasText: mixed[0].full_name }).getByText("Bằng mã", { exact: true })).toBeVisible();
  await expect(table.getByRole("row").filter({ hasText: mixed[1].full_name }).getByText("Được gán", { exact: true })).toBeVisible();
  await expect(table.getByText("Danh sách lớp", { exact: true })).toHaveCount(0);
  await expect(more).toHaveCount(0);
  await page.getByRole("tab", { name: /Chờ duyệt/ }).click();
  await expect(page.getByRole("table", { name: "Yêu cầu chờ duyệt" }).getByText(pending.full_name)).toBeVisible();
  await expect(via).toHaveCount(0);
  expect(requests).toEqual(["ACTIVE//", "ACTIVE//mixed", "ACTIVE/STUDENT/", "ACTIVE//", "ACTIVE//mixed", "PENDING//"]);
});

test("class members page: bảng thành viên, tìm, đếm tab, mời ra có Hoàn tác (chỉ giảng viên)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung; 375 px kiểm trong ca riêng");
  const st = await openMembers(page, "TEACHER", [mem("s1", "Nguyễn Văn An"), mem("s2", "Trần Thị Bình"), mem("s3", "Lê Cường", "PENDING")]);
  await expect(page.locator("table tbody tr")).toHaveCount(2);
  await expect(page.getByRole("tab", { name: /Thành viên/ })).toContainText("2");
  await expect(page.getByRole("tab", { name: /Chờ duyệt/ })).toContainText("1");
  await page.getByLabel("Tìm thành viên").fill("bình");
  await expect(page.locator("table tbody tr")).toHaveCount(1);
  await page.getByLabel("Tìm thành viên").fill("");
  const row = page.locator("table tbody tr").filter({ hasText: "Nguyễn Văn An" });
  await row.getByRole("button", { name: /Thao tác cho Nguyễn Văn An/ }).click();
  await page.getByRole("menuitem", { name: "Mời ra khỏi lớp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã mời Nguyễn Văn An ra khỏi lớp" })).toBeVisible();
  await expect(page.locator("table tbody tr").filter({ hasText: "Nguyễn Văn An" })).toHaveCount(0);
  expect(st.ops).toEqual(["delete s1"]);
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect.poll(() => st.ops).toEqual(["delete s1", "undo s1"]);
  await expect(page.getByRole("tab", { name: /Trợ giảng/ })).toBeVisible();
});

test("class members page: chọn nhiều → Duyệt N, Hoàn tác gọi undo cho từng người; từ chối; ?tab=pending", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  const st = await openMembers(page, "TA", [mem("p1", "Chờ Một", "PENDING"), mem("p2", "Chờ Hai", "PENDING"), mem("p3", "Chờ Ba", "PENDING"), mem("s1", "Đã Vào")], "/class/members?tab=pending");
  await expect(page.getByRole("tab", { name: /Chờ duyệt/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("table tbody tr")).toHaveCount(3);
  await expect(page.getByRole("tab", { name: /Trợ giảng/ })).toHaveCount(0); // TA không quản lý trợ giảng
  await page.getByRole("checkbox", { name: /Chọn tất cả/i }).check();
  await page.getByRole("button", { name: "Duyệt 3" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã duyệt 3 yêu cầu" })).toBeVisible();
  await expect(page.locator("table tbody tr")).toHaveCount(0);
  expect(st.ops.sort()).toEqual(["approve p1", "approve p2", "approve p3"]);
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect.poll(() => st.ops.filter((o) => o.startsWith("undo")).sort()).toEqual(["undo p1", "undo p2", "undo p3"]);
  await expect(page.locator("table tbody tr")).toHaveCount(3);
  await page.locator("table tbody tr").filter({ hasText: "Chờ Một" }).getByRole("button", { name: "Từ chối" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã từ chối Chờ Một" })).toBeVisible();
  expect(st.ops.at(-1)).toBe("reject p1");
});

test("class members page: hàng email chưa khớp MSSV — giảng viên xác nhận ngắn rồi duyệt; TA không thấy nút Duyệt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  const rows = [mem("m1", "Trùng Mssv", "PENDING", { warning: "EMAIL_MISMATCH" })];
  const st = await openMembers(page, "TEACHER", rows, "/class/members?tab=pending");
  const row = page.locator("table tbody tr").filter({ hasText: "Trùng Mssv" });
  await expect(row.getByText("Email chưa khớp MSSV")).toBeVisible();
  await row.getByRole("button", { name: "Duyệt" }).click();
  await expect(page.getByText("Email của người này khác email trong danh sách lớp. Chỉ duyệt nếu bạn chắc đúng là sinh viên này.")).toBeVisible();
  expect(st.ops).toEqual([]); // chưa gọi gì cho tới khi xác nhận
  await page.getByRole("button", { name: "Duyệt Trùng Mssv" }).click();
  await expect.poll(() => st.ops).toEqual(["approve m1"]);
  expect(st.bodies[0]).toEqual({ confirm_mismatch: true });
});

test("class members page: TA không có nút Duyệt ở hàng email chưa khớp", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  await openMembers(page, "TA", [mem("m1", "Trùng Mssv", "PENDING", { warning: "EMAIL_MISMATCH" })], "/class/members?tab=pending");
  const row = page.locator("table tbody tr").filter({ hasText: "Trùng Mssv" });
  await expect(row.getByText("Email chưa khớp MSSV")).toBeVisible();
  await expect(row.getByRole("button", { name: /Duyệt/ })).toHaveCount(0);
  await expect(row.getByText("Chờ giảng viên duyệt")).toBeVisible();
});

test("class members page: rỗng, tab Trợ giảng (thêm / bớt), sinh viên bị chặn, 375 px sạch", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "bảng dùng chung");
  const st = await openMembers(page, "TEACHER", [mem("t1", "Trợ Giảng Một", "ACTIVE", { role_in_course: "TA" })], "/class/members?tab=pending");
  await expect(page.getByText("Chưa có yêu cầu nào chờ duyệt")).toBeVisible();
  const puts: Json[] = [];
  await page.route(`**/api/v1/courses/${C1}/assistants`, (r) => { puts.push(JSON.parse(r.request().postData() ?? "{}") as Json); return fulfill(r, 200, { teacher: null, assistants: [], changed: { teacher: false, added_ta: [], removed_ta: [] } }); });
  await page.getByRole("tab", { name: "Trợ giảng" }).click();
  await expect(page.locator("table tbody tr").filter({ hasText: "Trợ Giảng Một" })).toBeVisible();
  await page.getByLabel("Chọn trợ giảng").selectOption("ta9");
  await page.getByRole("button", { name: "Thêm" }).click();
  await expect.poll(() => puts).toEqual([{ ta_ids: ["t1", "ta9"] }]);
  await page.locator("table tbody tr").filter({ hasText: "Trợ Giảng Một" }).getByRole("button", { name: "Bớt" }).click();
  await expect.poll(() => puts.at(-1)).toEqual({ ta_ids: [] });
  void st;
  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { timeout: 5000 }).toBeLessThanOrEqual(0);
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  const a = await runAudit(page, AUDIT_SRC);
  expect(a.ox).toBeLessThanOrEqual(0);
  expect(await page.evaluate(TOUCH_SRC)).toEqual([]);
});

test("class members page: sinh viên → màn chặn quyền", async ({ page }) => {
  await login(page, "STUDENT", [item(C1, "761988", "STUDENT")]);
  await page.goto("/class/members");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
});

const REPORT = {
  total: 30, created_users: 28, linked_existing: 0, already_member: 0, pending_unverified: 0, skipped_removed: 0, dry_run: true,
  errors: [
    { row: 7, field: "email", code: "INVALID_EMAIL", message: "Email không đúng dạng." },
    { row: 19, field: "full_name", code: "MISSING_NAME", message: "Thiếu họ và tên." },
  ],
};

test("roster import ui: chọn tệp → xem trước đúng dòng 7 và 19 → Nhập 28 sinh viên; TA không thấy tab", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "375 px kiểm ở ca sau");
  await openMembers(page, "TEACHER", [mem("s1", "Nguyễn Văn An")]);
  const calls: { dry: boolean; key: string | undefined; ctype: string | undefined; invites: boolean }[] = [];
  await page.route(`**/api/v1/courses/${C1}/roster/import**`, (r) => {
    const req = r.request();
    const dry = new URL(req.url()).searchParams.get("dry_run") === "true";
    calls.push({ dry, key: req.headers()["idempotency-key"], ctype: req.headers()["content-type"], invites: (req.postData() ?? "").includes("true") });
    return fulfill(r, 200, dry ? REPORT : { ...REPORT, dry_run: false });
  });
  await page.getByRole("tab", { name: "Nhập danh sách" }).click();
  await expect(page.getByText("Thả tệp CSV hoặc XLSX vào đây.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn tệp" })).toBeVisible();
  await expect(page.getByLabel("Gửi thư mời cho sinh viên chưa có tài khoản")).toBeChecked();
  await expect(page.getByRole("button", { name: "Xem trước" })).toHaveCount(0);
  await page.getByLabel("Tệp danh sách lớp").setInputFiles("e2e/fixtures/roster-2-loi.csv");
  await page.getByRole("button", { name: "Xem trước" }).click();
  await expect(page.getByRole("cell", { name: 'Dòng 7 · Email · "Email không đúng dạng."' })).toBeVisible();
  await expect(page.getByRole("cell", { name: 'Dòng 19 · Họ và tên · "Thiếu họ và tên."' })).toBeVisible();
  await expect(page.getByText(/28 sẽ được nhập/)).toBeVisible();
  const go = page.getByRole("button", { name: "Nhập 28 sinh viên" });
  await expect(go).toBeEnabled();
  expect(await page.getByRole("button", { name: "Xem trước" }).count()).toBe(0);
  await go.click();
  await expect(page.getByRole("status").filter({ hasText: "Đã nhập 28 sinh viên · 2 dòng lỗi chưa nhập." })).toBeVisible();
  expect(calls.map((c) => c.dry)).toEqual([true, false]);
  expect(calls[1].key).toMatch(/^ep-/);
  expect(calls[1].ctype).toContain("multipart/form-data; boundary=");
  await page.getByRole("tab", { name: "Thành viên" }).click();
  await expect(page.getByRole("tab", { name: "Nhập danh sách" })).toBeVisible();
});

test("roster import ui: TA không thấy tab", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "luồng giống nhau ở 375 px");
  await openMembers(page, "TA", [mem("s1", "Nguyễn Văn An")]);
  await expect(page.getByRole("tab", { name: "Nhập danh sách" })).toHaveCount(0);
});

test("roster import ui: tệp sai loại / quá lớn báo tại vùng thả; mất mạng giữ tệp và Gửi lại dùng cùng khoá", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "luồng giống nhau ở 375 px");
  await openMembers(page, "TEACHER", [mem("s1", "Nguyễn Văn An")], "/class/members?tab=import");
  const input = page.getByLabel("Tệp danh sách lớp");
  await input.setInputFiles({ name: "danh-sach.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
  await expect(page.getByText("Tệp phải là CSV hoặc XLSX.")).toBeVisible();
  await input.setInputFiles({ name: "lon.csv", mimeType: "text/csv", buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 97) });
  await expect(page.getByText("Tệp quá lớn. Tối đa 2 MB.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Xem trước" })).toHaveCount(0);

  // 422 của máy chủ: nêu tên cột thiếu.
  await page.route(`**/api/v1/courses/${C1}/roster/import**`, (r) => fulfill(r, 422, apiErr("VALIDATION_FAILED", [{ field: "file", code: "MISSING_COLUMN", message: "Thiếu cột MSSV." }])));
  await input.setInputFiles({ name: "thieu.csv", mimeType: "text/csv", buffer: Buffer.from("Email,Họ và tên\na@x.test,A\n") });
  await page.getByRole("button", { name: "Xem trước" }).click();
  await expect(page.getByText("Thiếu cột MSSV.")).toBeVisible();
  await page.unroute(`**/api/v1/courses/${C1}/roster/import**`);

  // Mất mạng khi nhập thật: giữ tệp, "Gửi lại" dùng đúng khoá cũ, thành công thì hết thông báo.
  const keys: (string | undefined)[] = [];
  let down = true;
  await page.route(`**/api/v1/courses/${C1}/roster/import**`, (r) => {
    const req = r.request();
    if (new URL(req.url()).searchParams.get("dry_run") === "true") return fulfill(r, 200, { ...REPORT, errors: [], created_users: 2, total: 2 });
    keys.push(req.headers()["idempotency-key"]);
    if (down) return r.abort("internetdisconnected");
    return fulfill(r, 200, { ...REPORT, errors: [], created_users: 2, total: 2, dry_run: false });
  });
  await input.setInputFiles({ name: "hai.csv", mimeType: "text/csv", buffer: Buffer.from("Email,Họ và tên,MSSV\na@x.test,A,B20DC00001\nb@x.test,B,B20DC00002\n") });
  await page.getByRole("button", { name: "Xem trước" }).click();
  await page.getByRole("button", { name: "Nhập 2 sinh viên" }).click();
  await expect(page.getByText("Mất kết nối. Tệp vẫn được giữ")).toBeVisible();
  await expect(page.getByText("hai.csv")).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Gửi lại" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã nhập 2 sinh viên." })).toBeVisible();
  expect(keys.length).toBeGreaterThanOrEqual(2);
  expect(new Set(keys).size).toBe(1);
});

test("roster import ui: 375 px không tràn ngang", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "chỉ dự án 375 px");
  await openMembers(page, "TEACHER", [mem("s1", "Nguyễn Văn An")], "/class/members?tab=import");
  await page.route(`**/api/v1/courses/${C1}/roster/import**`, (r) => fulfill(r, 200, REPORT));
  await page.getByLabel("Tệp danh sách lớp").setInputFiles("e2e/fixtures/roster-2-loi.csv");
  await page.getByRole("button", { name: "Xem trước" }).click();
  await expect(page.getByRole("button", { name: "Nhập 28 sinh viên" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { timeout: 5000 }).toBeLessThanOrEqual(0);
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  const a = await runAudit(page, AUDIT_SRC);
  expect(a.ox).toBeLessThanOrEqual(0);
  expect(a.cut).toEqual([]);
  expect(await page.evaluate(TOUCH_SRC)).toEqual([]);
});

test("share sources section: chỉ hiện khi có nguồn đủ điều kiện; dùng lại tại chỗ, không toast; TA không thấy", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "luồng giống nhau ở 375 px");
  let sources: Json[] = [{ id: C2, class_code: "761987", name: "An ninh mạng", semester: "2026-2027-HK1", documents: 6 }];
  const shares: Json[] = [];
  const mock = async () => {
  await page.route(`**/api/v1/courses/${C1}/share-sources`, (r) => fulfill(r, 200, { items: sources }));
  await page.route(`**/api/v1/courses/${C1}/share-from`, (r) => {
    shares.push(JSON.parse(r.request().postData() ?? "{}") as Json);
    return fulfill(r, 200, { shared: { documents: shares.length === 1 ? 6 : 0 }, skipped: [] });
  });
  };
  await openSettings(page, "TEACHER", { before: mock });
  await expect(page.getByRole("heading", { name: "Dùng lại nội dung từ lớp khác" })).toBeVisible();
  await expect(page.getByText(/Lớp 761987 · An ninh mạng/)).toBeVisible();
  await page.getByRole("button", { name: "Dùng lại tài liệu" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã dùng lại 6 tài liệu từ lớp 761987." })).toBeVisible();
  expect(shares).toEqual([{ source_course_id: C2, what: ["documents"] }]);
  await page.getByRole("button", { name: "Dùng lại tài liệu" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Lớp 761987 chưa có tài liệu để dùng lại." })).toBeVisible();
  await expect(page.locator("main [role=alert]")).toHaveCount(0);

  sources = [];
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mã và cài đặt tham gia", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dùng lại nội dung từ lớp khác" })).toHaveCount(0);
});

test("share sources section: TA không gọi share-sources và không thấy mục", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "luồng giống nhau ở 375 px");
  let called = 0;
  await openSettings(page, "TA", { before: async () => { await page.route(`**/api/v1/courses/${C1}/share-sources`, (r) => { called++; return fulfill(r, 200, { items: [] }); }); } });
  await expect(page.getByRole("heading", { name: "Dùng lại nội dung từ lớp khác" })).toHaveCount(0);
  expect(called).toBe(0);
});

test("@real course picker với seed: GV 2 lớp, SV A 2 lớp, SV B 1 lớp, SV D chưa có lớp", async () => {
  test.skip(true, "@real — cần compose + seed (US-P2-12); chạy tay theo handoff dev-US-P2-07");
});

test("@real roster import ui + share sources section (seed): GV lớp 2 nhập roster-2-loi.csv thấy dòng 7 và 19, nút Nhập 28 sinh viên; TA không thấy tab; GV khác học phần không thấy mục chia sẻ", async () => {
  test.skip(true, "@real — cần compose + seed (US-P2-12)");
});

test("@real join flow end to end (375 × 812): D xem trước và vào lớp 2, giảng viên duyệt, tạo lại mã, 6 mã sai ⇒ 429", async () => {
  test.skip(true, "@real — cần compose + seed (US-P2-12); phần tương đương chạy được: TestJoinGuessSimulation, TestRegenerateOldCodeDeadImmediately, TestApproveReject và các ca 'join page' / 'class members page'");
});

// US-P5-04 AC6: nhóm "Ngưỡng cần chú ý" trong cài đặt lớp.
function riskApi(page: Page, server: { risk: Json; version: number }, put: (b: Json) => { status: number; body: unknown } | null = () => null) {
  const log = { put: [] as Json[] };
  return {
    log,
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}`, (r) => fulfill(r, 200, { id: C1, class_code: "761988", settings: { escalation_threshold: "0.80", version: server.version, risk: server.risk } }));
      await page.route(`**/api/v1/courses/${C1}/settings`, (r) => {
        const b = JSON.parse(r.request().postData() ?? "{}") as { risk: Json; version: number };
        log.put.push(b);
        const forced = put(b);
        if (forced) return fulfill(r, forced.status, forced.body);
        server.risk = { ...server.risk, ...b.risk };
        server.version += 1;
        return fulfill(r, 200, { id: C1, settings: { escalation_threshold: "0.80", version: server.version, risk: server.risk } });
      });
    },
  };
}
const RISK0 = { attendance_ok_min: "0.70", activity_min_per_week: 1, study_min_minutes: 60, signals_required: 2, absent_alert: 3 };

test("risk thresholds: năm dòng nhãn + thanh + giá trị; kéo đổi ngay, lưu MỘT lần sau khi dừng; 409 hoàn lại", async ({ page }) => {
  const server = { risk: { ...RISK0 }, version: 3 };
  let n = 0;
  const api = riskApi(page, server, () => {
    if (++n < 2) return null;
    server.risk = { ...server.risk, absent_alert: 4 }; // người khác vừa đổi
    server.version = 7;
    return { status: 409, body: apiErr("VERSION_CONFLICT", { current_version: 7 }) };
  });
  await openSettings(page, "TEACHER", { before: api.before });
  await expect(page.getByRole("heading", { name: "Ngưỡng cần chú ý" })).toBeVisible();
  for (const label of ["Tỷ lệ có mặt tối thiểu", "Hoạt động tối thiểu mỗi tuần", "Phút học tối thiểu mỗi tuần", "Số tín hiệu thấp để tính", "Vắng nhiều từ"]) await expect(page.getByRole("slider", { name: label })).toBeVisible();
  await expect(page.locator("[data-part=risk-attendance_ok_min]")).toHaveText("70 %");
  await expect(page.locator("[data-part=risk-absent_alert]")).toHaveText("3 buổi");
  const absent = page.getByRole("slider", { name: "Vắng nhiều từ" });
  await absent.fill("5");
  await expect(page.locator("[data-part=risk-absent_alert]")).toHaveText("5 buổi"); // lạc quan
  await expect.poll(() => api.log.put.length).toBe(1);
  expect(api.log.put[0]).toEqual({ risk: { absent_alert: 5 }, version: 3 });
  await page.getByRole("slider", { name: "Tỷ lệ có mặt tối thiểu" }).fill("0.85");
  await expect.poll(() => api.log.put.length).toBe(2);
  expect(api.log.put[1]).toEqual({ risk: { attendance_ok_min: "0.85" }, version: 4 });
  await expect(page.getByText("Vừa có người đổi. Đã nạp lại giá trị mới.")).toBeVisible();
  await expect(page.locator("[data-part=risk-attendance_ok_min]")).toHaveText("70 %"); // hoàn về giá trị thật
  await expect(page.locator("[data-part=risk-absent_alert]")).toHaveText("4 buổi");
});

test("risk thresholds: TA chỉ xem, không gửi PUT", async ({ page }) => {
  const api = riskApi(page, { risk: { ...RISK0, signals_required: 3 }, version: 1 });
  await openSettings(page, "TA", { before: api.before });
  const s = page.getByRole("slider", { name: "Số tín hiệu thấp để tính" });
  await expect(s).toBeDisabled();
  await expect(page.locator("[data-part=risk-signals_required]")).toHaveText("3");
  expect(api.log.put).toHaveLength(0);
});

test("class settings attendance: bật hiện chu kỳ / muộn / yêu cầu; vị trí hiện dòng thông báo; lưu CẢ chính sách; 422 tại ô; TA chỉ xem", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.005, longitude: 105.843 });
  const server: { version: number; attendance: Json } = { version: 2, attendance: { self_checkin: false, rotate_seconds: 10, late_after_min: 15, require: "WEB", geo_check: false } };
  const puts: Json[] = [];
  await openSettings(page, "TEACHER", {
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}`, (r) => fulfill(r, 200, { id: C1, class_code: "761988", settings: { escalation_threshold: "0.80", version: server.version }, attendance: server.attendance }));
      await page.route(`**/api/v1/courses/${C1}/settings`, (r) => {
        const b = JSON.parse(r.request().postData() ?? "{}") as { attendance: Json; version: number };
        puts.push(b as unknown as Json);
        const cidrs = (b.attendance.campus_cidrs as string[] | undefined) ?? [];
        if (cidrs.includes("khong-hop-le")) return fulfill(r, 422, apiErr("VALIDATION_FAILED", [{ field: "attendance.campus_cidrs", code: "CIDR", message: "Mạng không hợp lệ: khong-hop-le." }]));
        server.version += 1;
        server.attendance = { ...b.attendance, geo_check: Boolean(b.attendance.geofence) };
        return fulfill(r, 200, { id: C1, settings: { escalation_threshold: "0.80", version: server.version }, attendance: server.attendance });
      });
    },
  });
  const box = page.locator("[data-part=attendance-settings]");
  await expect(box.getByRole("switch", { name: "Điểm danh bằng mã" })).toBeVisible();
  await expect(box.getByLabel("Chu kỳ mã (giây)")).toHaveCount(0); // tắt: chưa có trường nào khác
  await box.getByRole("switch", { name: "Điểm danh bằng mã" }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toMatchObject({ version: 2, attendance: { self_checkin: true, rotate_seconds: 10, late_after_min: 15, require: "WEB", campus_cidrs: [] } });
  await box.getByLabel("Chu kỳ mã (giây)").fill("20");
  await box.getByLabel("Chu kỳ mã (giây)").blur();
  await expect.poll(() => puts.length).toBe(2);
  expect(puts[1]).toMatchObject({ version: 3, attendance: { self_checkin: true, rotate_seconds: 20, require: "WEB" } });
  await box.getByRole("radio", { name: "Chỉ app" }).click();
  await expect.poll(() => puts.length).toBe(3);
  expect(puts[2]).toMatchObject({ version: 4, attendance: { self_checkin: true, rotate_seconds: 20, require: "APP" } });

  // Vị trí: dòng thông báo hiện cùng công tắc; lưu kèm toạ độ + bán kính
  await expect(box.locator("[data-part=geo-notice]")).toHaveCount(0);
  await box.getByRole("switch", { name: "Vị trí" }).click();
  await expect(box.locator("[data-part=geo-notice]")).toHaveText("Lớp này kiểm tra vị trí khi điểm danh.");
  await expect.poll(() => puts.length).toBe(4);
  expect((puts[3].attendance as Json).geofence).toMatchObject({ radius_m: 150 });
  await box.getByLabel("Bán kính (m)").fill("100");
  await expect.poll(() => puts.length).toBe(5);
  expect(((puts[4].attendance as Json).geofence as Json).radius_m).toBe(100);

  // 422 hiện tại ô; chữ đã gõ giữ nguyên
  await box.getByLabel("Mạng trường").fill("khong-hop-le");
  await expect(box.getByText("Mạng không hợp lệ: khong-hop-le.")).toBeVisible();
  await expect(box.getByLabel("Mạng trường")).toHaveValue("khong-hop-le");
});

test("class settings attendance: TA thấy chính sách nhưng mọi ô bị khoá, không gửi PUT", async ({ page }) => {
  const puts: Json[] = [];
  await openSettings(page, "TA", {
    before: async () => {
      await page.route(`**/api/v1/courses/${C1}`, (r) => fulfill(r, 200, { id: C1, class_code: "761988", settings: { escalation_threshold: "0.80", version: 1 }, attendance: { self_checkin: true, rotate_seconds: 15, late_after_min: 10, require: "WEB", geo_check: false } }));
      await page.route(`**/api/v1/courses/${C1}/settings`, (r) => { puts.push({}); return fulfill(r, 200, {}); });
    },
  });
  const box = page.locator("[data-part=attendance-settings]");
  await expect(box.getByRole("switch", { name: "Điểm danh bằng mã" })).toHaveAttribute("aria-checked", "true");
  await expect(box.getByLabel("Chu kỳ mã (giây)")).toBeDisabled();
  await expect(box.getByLabel("Mạng trường")).toBeDisabled();
  expect(puts).toEqual([]);
});

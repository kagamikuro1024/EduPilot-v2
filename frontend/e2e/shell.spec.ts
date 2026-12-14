import { readFileSync } from "node:fs";
import { BASE_URL } from "./support/env";
import { expect, test, type Page } from "@playwright/test";
import { MOBILE_PRIMARY, navFor } from "../src/shared/shell/nav";
import { loadAudit } from "./support/audit";
import { COLOR_TOOLS, rgbOf } from "./support/colors";
import { settleGoto } from "./support/hydrate";
import { asDemo, asJwt, sessionBody, type DemoRole } from "./support/session";
import { attApi } from "./support/att-fixtures";

// US-PU-04: khung ứng dụng. Chỉ chạy ở dự án desktop (tự đặt bề rộng); bản dựng `build:gate` (mock bật, DEV_AUTH bật).
// Ca `no-backend` chạy ở bản dựng NEXT_PUBLIC_MOCK_SCREENS=0; các ca còn lại bị bỏ qua ở bản đó.
const MOCK_OFF = process.env.NEXT_PUBLIC_MOCK_SCREENS === "0";
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng");
});
const mockOnly = () => test.skip(MOCK_OFF, "bản dựng MOCK_SCREENS=0");

const ROLES: DemoRole[] = ["student", "ta", "teacher", "admin"];
const size = (page: Page, width: number, height = 900) => page.setViewportSize({ width, height });
const box = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => ({ w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height }));

test.beforeEach(({ page }) => {
  settleGoto(page);
});

test("metrics: sidebar 216 / 72 / ẩn; header 56; thu gọn nhớ ở ep:ui:sidebar", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  for (const [w, side] of [[1440, 216], [1100, 216], [1099, 72], [900, 72], [720, 72]] as const) {
    await size(page, w);
    await page.goto("/");
    await expect.poll(async () => (await box(page, "[data-part=sidebar]")).w, { message: `sidebar ở ${w}` }).toBe(side);
    expect((await box(page, "header")).h, `header ở ${w}`).toBe(56);
  }
  for (const w of [719, 375]) {
    await size(page, w, 800);
    await page.goto("/");
    await expect(page.locator("[data-part=sidebar]")).toHaveCount(0);
    await expect(page.locator("[data-part=bottom-nav]")).toBeVisible();
  }
  // thu gọn / mở lại ở ≥ 1100 và nhớ qua tải lại
  await size(page, 1440);
  await page.goto("/");
  const btn = page.getByRole("button", { name: /Thu gọn thanh bên/ });
  await expect(btn).toHaveAttribute("aria-expanded", "true");
  await btn.click();
  await expect.poll(async () => (await box(page, "[data-part=sidebar]")).w).toBe(72);
  await page.reload();
  await expect.poll(async () => (await box(page, "[data-part=sidebar]")).w).toBe(72);
  const v = await page.evaluate(() => localStorage.getItem("ep:ui:sidebar"));
  expect(v).toBe("collapsed");
  await page.getByRole("button", { name: /Mở rộng thanh bên/ }).click();
  await expect(page.getByRole("button", { name: /Thu gọn thanh bên/ })).toHaveAttribute("aria-expanded", "true");
  // nhãn có tên truy cập khi thu gọn
  await size(page, 900);
  await expect(page.locator("[data-part=sidebar] nav a").first()).toHaveAttribute("aria-label", /.+/);
});

test("chữ trên dải mất mạng đọc được: sidebar rộng, thu gọn, 375 và trang không sidebar", async ({ page, context, browser }) => {
  await asDemo(context, "teacher");
  await attApi(page);
  await size(page, 1440);
  await page.goto("/attendance");
  const sidebar = page.locator("[data-part=sidebar]");
  const offline = (p: Page) => p.locator("[data-part=offline-banner] [role=status]");
  const geometry = (p: Page) => offline(p).evaluate((el) => {
    const range = new Range();
    range.selectNodeContents(el.lastChild!);
    const rects = Array.from(range.getClientRects());
    return {
      left: el.getBoundingClientRect().left,
      readable: rects.length > 0 && rects.every((r) =>
        [r.left + 1, r.right - 1].every((x) => el.contains(document.elementFromPoint(x, (r.top + r.bottom) / 2)))),
    };
  });
  await expect(page.getByRole("table", { name: /^Điểm danh buổi/ })).toBeVisible();
  await context.setOffline(true);
  await page.locator("[data-part=att-save-bar]").getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(offline(page)).toHaveText("Chưa có mạng · 1 thay đổi chờ lưu");
  expect(await geometry(page)).toEqual({ left: (await sidebar.boundingBox())!.width, readable: true });
  await page.getByRole("button", { name: "Thu gọn thanh bên", exact: true }).click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await expect.poll(() => geometry(page)).toEqual({ left: (await sidebar.boundingBox())!.width, readable: true });
  await size(page, 375);
  await expect(sidebar).toBeHidden();
  expect(await geometry(page)).toEqual({ left: 0, readable: true });

  const guest = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1440, height: 900 } });
  try {
    const login = await guest.newPage();
    await login.goto("/login");
    await expect(login.getByRole("heading", { name: "Đăng nhập EduPilot", exact: true })).toBeVisible();
    await expect(login.locator("[data-part=sidebar]")).toHaveCount(0);
    await guest.setOffline(true);
    await expect(offline(login)).toHaveText("Mất kết nối mạng.");
    expect(await geometry(login)).toEqual({ left: 0, readable: true });
  } finally {
    await guest.close();
  }
});

test("metrics: thanh dưới không che nút cuối nội dung (375)", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "student");
  await size(page, 375, 800);
  await page.goto("/threads");
  await page.locator("main:not([aria-busy]) h1").first().waitFor(); // màn nạp lười (next/dynamic): chờ tiêu đề của chính màn, không chỉ khung main
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => {
    const nav = document.querySelector("[data-part=bottom-nav]")!.getBoundingClientRect();
    const main = document.querySelector("main")!;
    const last = Array.from(main.querySelectorAll("button, a, input, textarea")).filter((e) => (e as HTMLElement).offsetParent !== null).pop()!.getBoundingClientRect();
    return { navTop: nav.top, lastBottom: last.bottom, pad: parseFloat(getComputedStyle(main).paddingBottom) };
  });
  expect(r.lastBottom).toBeLessThanOrEqual(r.navTop + 0.5);
  expect(r.pad).toBeGreaterThanOrEqual(56);
});

test("mục đang chọn có nền xám, không vạch; khung vỏ nền đặc", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await page.goto("/attendance");
  const cur = page.locator("[data-part=sidebar] a[aria-current=page]");
  await expect(cur).toHaveCount(1);
  const st = await cur.evaluate((e) => ({ bar: getComputedStyle(e, "::before").content, bg: getComputedStyle(e).backgroundColor }));
  expect(st.bar).toBe("none");
  expect(await rgbOf(page, st.bg)).toBe(await rgbOf(page, "var(--ep-surface-strong)"));
  const info = await page.evaluate(() => {
    const redProbe = document.createElement("i");
    redProbe.style.color = getComputedStyle(document.documentElement).getPropertyValue("--ep-red");
    document.body.append(redProbe);
    const red = getComputedStyle(redProbe).color;
    redProbe.remove();
    const els = Array.from(document.querySelectorAll("[data-part=sidebar], [data-part=sidebar] *, header, header *"));
    const redBg = els.filter((e) => getComputedStyle(e).backgroundColor === red).length;
    const marks = document.querySelectorAll("[data-part=bell-dot], [data-part^=nav-badge-]").length;
    const shell = ["[data-part=sidebar]", "header"].map((q) => {
      const cs = getComputedStyle(document.querySelector(q)!);
      return { bf: cs.backdropFilter, bg: cs.backgroundColor };
    });
    return { redBg, marks, shell };
  });
  expect(info.redBg).toBeLessThanOrEqual(info.marks);
  for (const sh of info.shell) {
    expect(sh.bf === "none" || sh.bf === "").toBe(true);
    expect(sh.bg).not.toMatch(/rgba\(.*, 0(\.\d+)?\)$/);
  }
});

type Row = [string, string];
const NAV: Record<string, Row[]> = {
  student: [["Hôm nay", "/"], ["Chat riêng", "/chat"], ["Hỏi đáp công khai", "/threads"], ["Bài tập", "/assignments"], ["Luyện đề", "/practice"], ["Bài thi", "/exams"], ["Điểm danh", "/checkin"], ["Thư viện", "/library"], ["Lịch", "/calendar"], ["Kết quả của tôi", "/me"]],
  "student-no-course": [["Hôm nay", "/"]],
  ta: [["Hôm nay", "/"], ["Hộp thư hỗ trợ", "/inbox"], ["Sinh viên", "/students"], ["Điểm danh", "/attendance"], ["Sổ điểm", "/gradebook"], ["Chấm bài", "/grading"], ["Ngân hàng câu hỏi", "/questions"], ["Bài thi", "/exams"], ["Hỏi đáp công khai", "/threads"], ["Tài liệu", "/documents"], ["Lịch", "/calendar"], ["Lỗ hổng kiến thức", "/insights"], ["Số liệu lớp học", "/analytics"]],
  teacher: [],
  admin: [["Hôm nay", "/"], ["Quan sát AI", "/observability"], ["Lớp học", "/admin/courses"], ["Người dùng", "/admin/users"], ["Nhật ký", "/admin/audit"], ["Cấu hình LLM", "/settings/llm"], ["Tích hợp", "/settings/integrations"]],
};
NAV.teacher = [...NAV.ta, ["Quan sát AI", "/observability"], ["Cấu hình LLM", "/settings/llm"], ["Tích hợp", "/settings/integrations"]];

test("nav per role: nhãn + href + thứ tự khớp SRS 7.5", async ({ page, context }) => {
  mockOnly();
  for (const [ctx, rows] of Object.entries(NAV)) {
    await context.clearCookies();
    const noCourse = ctx === "student-no-course";
    await asDemo(context, ctx.startsWith("student") ? "student" : (ctx as DemoRole), { person: noCourse ? "sv-4" : undefined });
    await page.goto("/");
    await expect(page.locator("[data-part=sidebar] nav a")).toHaveCount(rows.length); // chờ phiên + khung dựng xong (CI chậm hơn máy dev)
    const got = await page.locator("[data-part=sidebar] nav a").evaluateAll((as) => as.map((a) => [(a.textContent ?? "").replace(/\d+$/, "").trim(), a.getAttribute("href")]));
    expect(got, ctx).toEqual(rows);
    if (ctx === "student") expect(await page.locator("body").innerText()).not.toContain("Cấu hình LLM");
    // nhóm
    if (ctx === "teacher") {
      const groups = await page.locator("[data-part=sidebar] nav p").allTextContents();
      expect(groups).toEqual(["Làm việc", "Đánh giá", "Nội dung", "Hiểu lớp học", "Hệ thống"]);
    }
    if (ctx === "ta") expect(await page.locator("[data-part=sidebar] nav p").allTextContents()).not.toContain("Hệ thống");
  }
  expect(navFor("teacher").flatMap((g) => g.items)).toHaveLength(16);
});

test("S09-2: sidebar GV hiện đủ 16 mục ở 1440 × 900 không cuộn", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await size(page, 1440);
  await page.goto("/");
  const nav = page.locator("#sidebar-nav");
  await expect(nav.getByRole("link")).toHaveCount(16);
  await expect(nav.getByRole("link", { name: "Hôm nay" })).toHaveAttribute("aria-current", "page");
  expect(await nav.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await expect(nav.getByText("Hệ thống")).toHaveCSS("font-size", "13px");
  await expect(nav.getByText("Hệ thống")).toHaveCSS("font-weight", "500");
});

test("S09-3/4: ADMIN 360/390 một dòng, cỡ chữ 200% không cắt nhãn", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "admin");
  for (const width of [360, 390]) {
    await size(page, width, 844);
    await page.goto("/");
    const top = page.locator("[data-part=topbar]");
    const bottom = page.locator("[data-part=bottom-nav]");
    const navLabels = bottom.locator("a > span:last-child, button > span:last-child");
    await expect(top.getByText("Toàn hệ thống", { exact: true })).toBeVisible();
    const settings = bottom.getByRole("link", { name: "Cấu hình LLM", exact: true });
    await expect(settings).toHaveAttribute("href", "/settings/llm");
    await expect(settings).toHaveText("Cấu hình");
    const observe = bottom.getByRole("link", { name: "Quan sát AI", exact: true });
    await expect(observe).toHaveAttribute("href", "/observability");
    await expect(observe).toHaveText("Quan sát");
    await expect(bottom.getByRole("link", { name: "Hôm nay" })).toHaveAttribute("aria-current", "page");
    expect((await top.boundingBox())!.height).toBe(56);
    expect(await navLabels.evaluateAll((labels) => labels.map((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getClientRects().length;
    }))).toEqual([1, 1, 1, 1, 1]);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await bottom.evaluate((nav) => [...nav.children].every((item) => item.scrollWidth <= item.clientWidth && item.scrollHeight <= item.clientHeight))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

// M21 (US-PU-04 AC1, techlead-ui f6a5b0c6): 720–1099 px thanh bên thu gọn — rê chuột / Tab vào mục thì nhãn HIỆN thành chip bên phải thanh.
test("1024: thanh bên thu gọn — hover và Tab hiện nhãn mục (chip), không tràn ngang", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "1024 là ca desktop");
  mockOnly();
  await asDemo(context, "teacher");
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/");
  const rail = page.locator("[data-part=sidebar]");
  const item = page.locator("#sidebar-nav a").first();
  const name = (await item.getAttribute("aria-label"))!; // thu gọn: nhãn ẩn khỏi DOM nhìn, tên nằm ở aria-label
  const chip = page.locator("[data-part=nav-tip]");
  await expect(chip).toHaveCount(0);
  await item.hover();
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText(name);
  const railW = (await rail.boundingBox())!.width;
  const box = (await chip.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(railW - 1); // chip nằm NGOÀI thanh (bên phải)
  expect(box.x + box.width).toBeLessThanOrEqual(1024); // không tràn màn
  // chip KHÔNG nằm trong khung cuộn của nav (nav overflow-y:auto cắt mọi thứ tràn ngang) ⇒ không bị cắt
  expect(await chip.evaluate((el) => el.closest("#sidebar-nav") === null && el.closest("[data-part=sidebar]") !== null)).toBe(true);
  await page.mouse.move(700, 700);
  await expect(chip).toHaveCount(0);
  // bàn phím: Tab tới mục trong thanh bên ⇒ chip hiện như khi rê chuột
  await page.locator("body").click({ position: { x: 900, y: 700 } });
  for (let i = 0; i < 40 && (await page.locator("#sidebar-nav a:focus-visible").count()) === 0; i++) await page.keyboard.press("Tab");
  const focused = page.locator("#sidebar-nav a:focus-visible").first();
  await expect(focused).toBeVisible();
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText((await focused.getAttribute("aria-label"))!);
  expect((await chip.boundingBox())!.x + (await chip.boundingBox())!.width).toBeLessThanOrEqual(1024);
});

test("badges: chỉ inbox / grading; không viết cứng số trong nav.ts", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await page.goto("/");
  const keys = await page.locator("[data-part^=nav-badge-]").evaluateAll((es) => es.map((e) => e.getAttribute("data-part")!.replace("nav-badge-", "")));
  for (const k of keys) expect(["inbox", "grading"]).toContain(k);
  expect(readFileSync("src/shared/shell/nav.ts", "utf8").split("\n").filter((l) => /badge: [0-9]/.test(l))).toHaveLength(0);
  // mọi huy hiệu hiện đều khác 0
  for (const t of await page.locator("[data-part^=nav-badge-]").allTextContents()) expect(Number(t)).toBeGreaterThan(0);
});

test("mobile: ≤ 5 đích, Thêm đủ mục còn lại, đóng bằng Esc trả focus, không tràn ngang", async ({ page, context }) => {
  mockOnly();
  for (const role of ROLES) {
    for (const w of [375, 390]) {
      await context.clearCookies();
      await asDemo(context, role);
      await size(page, w, 844);
      await page.goto("/");
      const items = page.locator("[data-part=bottom-nav] a, [data-part=bottom-nav] button");
      expect(await items.count(), `${role}@${w}`).toBeLessThanOrEqual(5);
      for (const h of await items.evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
      const total = navFor(role, true).flatMap((g) => g.items).length;
      const more = page.locator("[data-part=bottom-nav]").getByRole("button", { name: "Thêm" });
      await more.click();
      const dlg = page.locator("dialog[open]");
      expect(await dlg.locator("a").count(), `${role} Thêm`).toBe(total - MOBILE_PRIMARY[role].length);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await expect(more).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
  }
});

test("topbar: không h1, 4 nhóm điều khiển, hồ sơ có aria-label Tài khoản", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await page.goto("/");
  await expect(page.locator("header h1")).toHaveCount(0);
  await expect(page.locator("header > button, header > div > button, header > div > div > button")).not.toHaveCount(0);
  const groups = await page.evaluate(() => ({
    course: !!document.querySelector('header button[aria-label^="Chọn lớp"]'),
    search: !!document.querySelector("header button:has(kbd)"),
    bell: !!document.querySelector('header button[aria-label^="Thông báo"]'),
    profile: !![...document.querySelectorAll("header button")].some((b) => /Tài khoản: /.test(b.textContent ?? "")),
  }));
  expect(groups).toEqual({ course: true, search: true, bell: true, profile: true });
  await page.getByRole("button", { name: /^Tài khoản: / }).click();
  await expect(page.getByRole("menuitem", { name: "Đăng xuất" })).toBeVisible();
});

test("palette: Ctrl K, bỏ dấu, activedescendant, Esc trả focus, vai SV chỉ thấy «Điểm danh» của mình (/checkin)", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await page.goto("/");
  await page.locator("main").waitFor();
  await page.waitForTimeout(300); // chờ hydrate trước khi bấm phím tắt
  const opener = page.getByRole("button", { name: "Tìm nhanh hoặc đi đến" });
  await opener.focus();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Tìm nhanh hoặc đi đến" });
  await expect(input).toBeFocused();
  await input.fill("diem danh");
  await expect(page.getByRole("option").first()).toHaveText(/Điểm danh/);
  const id = await input.getAttribute("aria-activedescendant");
  expect(id).toBeTruthy();
  await input.fill("d");
  await page.keyboard.press("ArrowDown");
  expect(await input.getAttribute("aria-activedescendant")).not.toBe(id);
  await input.fill("diem danh");
  for (let i = 0; i < 10; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.getByRole("combobox").fill("diem danh");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/attendance$/);

  await context.clearCookies();
  await asDemo(context, "student");
  await page.goto("/");
  await page.locator("main").waitFor();
  await page.waitForTimeout(300); // chờ hydrate trước khi bấm phím tắt
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("diem danh");
  await expect(page.getByRole("option")).toHaveCount(1); // P-11-137: mục «Điểm danh» của sinh viên → /checkin (không phải của staff → /attendance)
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/checkin$/);
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("zzzz");
  await expect(page.getByText("Không thấy mục nào khớp.")).toBeVisible();
  await page.getByRole("combobox").fill("");
  await expect(page.getByRole("option")).toHaveCount(10);
});

test("notifications: chấm theo unread, mở không xoá chấm, rỗng, thông báo đọc một lần", async ({ page }) => {
  await page.goto("/dev/data");
  const demo = page.locator("[data-part=bell-demo]");
  const dot = demo.locator("[data-part=bell-dot]");
  await expect(dot).toHaveCount(1);
  await demo.getByRole("button", { name: /^Thông báo/ }).click();
  await expect(dot).toHaveCount(1); // mở khung không xoá chấm
  const rows = page.locator("[data-part=notifications] li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Thông báo số 1");
  await expect(rows.first()).toContainText("Hộp thư hỗ trợ · 2 phút trước");
  await page.keyboard.press("Escape");
  await demo.getByRole("button", { name: "Đọc hết" }).click();
  await expect(dot).toHaveCount(0);
  const live = demo.locator("[data-part=bell-live]");
  await expect(live).toHaveText("");
  await demo.getByRole("button", { name: "Thêm một thông báo" }).click();
  await expect(live).toHaveText("Có 1 thông báo mới");
  await demo.getByRole("button", { name: "Hiển thị lại" }).click();
  await expect(live).toHaveText("Có 1 thông báo mới"); // không đọc lại: nội dung không đổi ⇒ không có cập nhật mới
  const mutations = await live.evaluate(
    (el) =>
      new Promise<number>((res) => {
        let n = 0;
        new MutationObserver(() => n++).observe(el, { childList: true, characterData: true, subtree: true });
        document.querySelectorAll("button").forEach((b) => b.textContent === "Hiển thị lại" && b.click());
        setTimeout(() => res(n), 300);
      }),
  );
  expect(mutations).toBe(0);
  await demo.getByRole("button", { name: "Xoá hết" }).click();
  await demo.getByRole("button", { name: /^Thông báo/ }).click();
  await expect(page.getByText("Chưa có thông báo. Khi có việc cần bạn, nó sẽ hiện ở đây.")).toBeVisible();
});

test.describe("session", () => {
  test("phiên ADMIN thật: nav Admin, không đổi vai, có Đăng xuất; token không lộ ra storage / DOM / URL", async ({ page, context }) => {
    await context.clearCookies();
    const calls = await asJwt(page, "ADMIN", { email: "admin@ptit.edu.vn", fullName: "Quản Trị Thử" });
    await page.goto("/");
    await expect(page.locator("[data-part=sidebar] nav a").first()).toBeVisible();
    expect(calls.refresh).toBe(1);
    const nav = await page.locator("[data-part=sidebar] nav a").allTextContents();
    expect(nav.map((t) => t.trim())).toEqual(NAV.admin.map((r) => r[0]));
    const tok = sessionBody("ADMIN", { email: "admin@ptit.edu.vn" }).access_token.split(".")[1];
    expect(await page.evaluate((t) => document.body.innerHTML.includes(t) || JSON.stringify({ ...localStorage }).includes(t) || document.cookie.includes(t) || location.href.includes(t), tok)).toBe(false);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain("eyJ");
    await page.getByRole("button", { name: /^Tài khoản: / }).click();
    await expect(page.getByText("Đổi vai")).toHaveCount(0);
    await expect(page.getByText("admin@ptit.edu.vn").first()).toBeVisible();
    await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(calls.logout).toBe(1);
  });

  test("phiên STUDENT thật: màn mock dùng sv-2 + tên thật, SV bị chặn /settings/llm", async ({ page }) => {
    mockOnly();
    await asJwt(page, "STUDENT", { email: "sv@ptit.edu.vn", fullName: "Sinh Viên Thử" });
    await page.goto("/settings/llm");
    await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
    await page.getByRole("link", { name: "Về Hôm nay" }).click();
    await expect(page.locator("[data-part=sidebar] nav a")).toHaveText(NAV.student.map((r) => r[0])); // tự thử lại: thanh bên dựng sau khi điều hướng phía máy khách
    await page.locator("[data-part=sidebar]").getByRole("link", { name: "Chat riêng" }).click(); // điều hướng trong trang: token ở bộ nhớ không mất
    await expect(page.getByRole("button", { name: /^Tài khoản: Sinh Viên Thử/ })).toBeVisible();
  });
});

test("forbidden: màn chặn, nút Về Hôm nay, 0 request /api/v1", async ({ page, context }) => {
  const api: string[] = [];
  // phiên giả (asDemo) gọi refresh / lớp của tôi / thông báo + SSE của chuông ở MỌI trang; màn bị chặn không được gọi thêm API nào khác
  page.on("request", (r) => /\/api\/v1\//.test(r.url()) && !/\/api\/v1\/(auth\/refresh|me\/courses|notifications|events)/.test(r.url()) && api.push(r.url()));
  const cases: Array<[DemoRole, string[]]> = [["student", ["/settings/llm", "/observability", "/admin/users"]], ["ta", ["/settings/llm", "/observability", "/admin/users"]], ["teacher", ["/admin/courses"]]];
  for (const [role, routes] of cases) {
    await context.clearCookies();
    await asDemo(context, role);
    for (const r of routes) {
      await page.goto(r);
      await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
      await expect(page.getByText(/^Trang này dành cho /)).toBeVisible();
      await expect(page.locator("main").getByRole("link", { name: "Về Hôm nay" })).toHaveCount(1);
      await expect(page.locator("main button")).toHaveCount(0);
    }
  }
  expect(api).toEqual([]);
  await context.clearCookies();
  await asDemo(context, "teacher");
  await page.goto("/settings/llm");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toHaveCount(0);
  await context.clearCookies();
  await asDemo(context, "student", { person: "sv-4" });
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "Bạn chưa vào lớp nào" })).toBeVisible();
});

test("no-backend: MOCK_SCREENS=0 → empty-no-backend đúng phase, 1 nút, nav còn", async ({ page, context }) => {
  test.skip(!MOCK_OFF, "chỉ ở bản dựng NEXT_PUBLIC_MOCK_SCREENS=0");
  const PHASE: Record<string, string> = { "/": "P2", "/admin/courses": "P2", "/admin/users": "P2", "/chat": "P3", "/threads": "P3", "/inbox": "P4", "/students": "P5", "/attendance": "P5", "/gradebook": "P6", "/me": "P6", "/grading": "P7", "/settings/integrations": "P7", "/documents": "P8", "/library": "P8", "/calendar": "P8", "/practice": "P9", "/insights": "P10", "/analytics": "P10", "/observability": "P10" };
  for (const role of ROLES) {
    await context.clearCookies();
    await asDemo(context, role);
    for (const item of navFor(role, true).flatMap((g) => g.items)) {
      if (item.href === "/settings/llm" || item.href === "/admin/users" || item.href === "/admin/courses" || item.href === "/questions" || item.href === "/exams") continue; // màn thật, không còn "chưa có backend"
      await page.goto(item.href);
      const e = page.locator("[data-part=empty-no-backend]");
      await expect(e, `${role} ${item.href}`).toHaveCount(1);
      await expect(e).toContainText(`giai đoạn ${PHASE[item.href]} `);
      await expect(e.locator("a, button")).toHaveCount(1);
      await expect(page.locator(`[data-part=sidebar] nav a[href="${item.href}"]`)).toHaveCount(1);
      if (role === "student") expect(await e.innerText()).not.toMatch(/RAG|PII|trace|provider|fallback/i);
    }
  }
  await context.clearCookies();
  await asDemo(context, "admin");
  await page.goto("/settings/llm");
  await expect(page.locator("[data-part=empty-no-backend]")).toHaveCount(0);
  await page.goto("/dev/ui");
  await expect(page.locator("[data-part=empty-no-backend]")).toHaveCount(0);
});

test("keyboard: Bỏ qua điều hướng đầu tiên, vào main, thứ tự header → sidebar → nội dung, Esc trả focus", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await page.goto("/");
  await page.locator("main").waitFor();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Bỏ qua điều hướng");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => !!document.activeElement?.closest("main") || document.activeElement?.id === "main")).toBe(true);
  expect(await page.locator("main").count()).toBe(1);
  expect(await page.locator("nav[aria-label]").count()).toBeGreaterThan(0);
  await page.goto("/analytics"); /* #23: /gradebook là màn thật */ // "/" là Hôm nay thật (US-P2-11) và không có phần tử nhận focus khi chưa đăng nhập; thứ tự focus kiểm ở một route mô phỏng
  const seq: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    seq.push(await page.evaluate(() => {
      const a = document.activeElement!;
      return a.closest("header") ? "header" : a.closest("aside") ? "sidebar" : a.closest("main") ? "main" : a.className.toString().includes("skip") ? "skip" : "other";
    }));
  }
  const collapsed = seq.filter((v, i) => i === 0 || v !== seq[i - 1]);
  expect(collapsed.slice(0, 4)).toEqual(["skip", "header", "sidebar", "main"]);
  // Esc trả focus: menu hồ sơ
  const prof = page.getByRole("button", { name: /^Tài khoản: / });
  await prof.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Đăng xuất" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(prof).toBeFocused();
});

test("regression-1.5: LEFT page-title 240 / 16, brand 56, logo 32, mark 28", async ({ page, context }) => {
  mockOnly();
  const { LEFT_SRC } = await loadAudit();
  await asDemo(context, "teacher");
  await size(page, 1440);
  await page.goto("/observability"); // kiểu work: cột bắt đầu ở 240
  expect(await page.evaluate(LEFT_SRC)).toBe(240);
  await page.goto("/analytics"); // kiểu read (P-107-1): cột 800 px căn giữa vùng nội dung → 428
  expect(await page.evaluate(LEFT_SRC)).toBe(428);
  expect((await box(page, "[data-part=sidebar] [data-part=brand]")).h).toBe(56);
  expect((await box(page, "[data-part=sidebar] [data-part=brand] img")).h).toBe(32);
  await size(page, 390, 844);
  await page.goto("/analytics");
  expect(await page.evaluate(LEFT_SRC)).toBe(16); // SRS §5.2: lề ngang mobile 16 px
  expect(await box(page, "header [data-part=brand] img")).toMatchObject({ w: 28, h: 28 });
});

test("touch: vùng chạm và tràn ngang ở 4 vai × 375/390", async ({ browser }) => {
  mockOnly();
  test.setTimeout(90_000);
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  for (const role of ROLES) {
    for (const w of [375, 390]) {
      // thiết bị cảm ứng thật (pointer: coarse) — vùng chạm 44 px chỉ áp dụng ở đó
      const context = await browser.newContext({ viewport: { width: w, height: 844 }, hasTouch: true, isMobile: true, locale: "vi-VN", baseURL: BASE_URL });
      await asDemo(context, role);
      const page = await context.newPage();
      for (const href of ["/", ...MOBILE_PRIMARY[role].slice(1, 3)]) {
        await page.goto(href);
        await page.locator("main").waitFor();
        await page.waitForTimeout(150);
        expect(await page.evaluate(TOUCH_SRC), `${role}@${w} ${href} touch`).toEqual([]);
        const a = (await page.evaluate(AUDIT_SRC)) as { ox: number };
        expect(a.ox, `${role}@${w} ${href} ox`).toBe(0);
      }
      await context.close();
    }
  }
});

test("BUG-PU04-1: bảng Thêm ở điện thoại là bảng trượt — đóng bằng bấm ngoài, vuốt xuống, Esc và trả focus về nút Thêm", async ({ browser }) => {
  mockOnly();
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "vi-VN", baseURL: BASE_URL });
  await asDemo(context, "teacher");
  const page = await context.newPage();
  await page.goto("/");
  await page.locator("main").waitFor();
  await page.waitForTimeout(300);
  const more = page.locator("[data-part=bottom-nav]").getByRole("button", { name: "Thêm" });
  const dlg = page.locator("dialog[open]");
  const open = async () => {
    await more.tap();
    await expect(dlg).toHaveCount(1);
  };

  await open();
  const box = (await dlg.boundingBox())!;
  expect(box.height, "bảng không phủ kín màn").toBeLessThan(844 - 60);
  expect(box.y + box.height).toBeGreaterThanOrEqual(843); // dính đáy
  expect(await dlg.locator("a").count()).toBe(navFor("teacher").flatMap((g) => g.items).length - MOBILE_PRIMARY.teacher.length);

  // 1) bấm ngoài (vùng nền phía trên bảng)
  await page.touchscreen.tap(195, 20);
  await expect(dlg).toHaveCount(0);
  await expect(more).toBeFocused();

  // 2) vuốt xuống (cử chỉ thật qua CDP)
  await open();
  const cdp = await context.newCDPSession(page);
  const y0 = box.y + 40;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: y0 }] });
  for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: y0 + i * 30 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(dlg).toHaveCount(0);
  await expect(more).toBeFocused();

  // 3) Esc
  await open();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(more).toBeFocused();
  await context.close();
});


// ---- US-UI-03 (sprint 5.5, D59): ba lớp nền của khung ----
test("frame layers: body = canvas; sidebar và thanh trên = surface (đặc) + đường kẻ; main không tự đặt nền", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await size(page, 1440);
  await page.goto("/");
  await page.locator("[data-part=sidebar]").waitFor();
  const css = await page.evaluate(() => {
    const c = (sel: string) => { const e = document.querySelector(sel)!; const s = getComputedStyle(e); return { bg: s.backgroundColor, br: s.borderRightWidth, bb: s.borderBottomWidth, brc: s.borderRightColor, bbc: s.borderBottomColor, filter: s.backdropFilter }; };
    return { body: c("body"), side: c("[data-part=sidebar]"), top: c("[data-part=topbar]"), main: c("main") };
  });
  const canvas = await rgbOf(page, "var(--ep-canvas)");
  const surface = await rgbOf(page, "var(--ep-surface)");
  const rule = await rgbOf(page, "var(--ep-rule)");
  expect(await rgbOf(page, css.body.bg)).toBe(canvas);
  expect(await rgbOf(page, css.side.bg)).toBe(surface);
  expect(await rgbOf(page, css.top.bg)).toBe(surface);
  expect(css.main.bg, "main không tự đặt nền riêng").toBe("rgba(0, 0, 0, 0)");
  expect(surface, "P-107-10: nền trang trắng = surface; panel tách bằng viền + bóng").toBe(canvas);
  expect([css.side.br, css.top.bb]).toEqual(["1px", "1px"]);
  expect(await rgbOf(page, css.side.brc)).toBe(rule);
  expect(await rgbOf(page, css.top.bbc)).toBe(rule);
  expect([css.side.filter, css.top.filter].every((f) => f === "none" || f === undefined || f === ""), "không backdrop-filter").toBe(true);
});

test("nav states: hover và đang chọn phân biệt; vòng mực và nhãn nhóm đủ tương phản", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "teacher");
  await size(page, 1440);
  await page.goto("/");
  await page.locator("[data-part=sidebar]").waitFor();
  const subtle = await rgbOf(page, "var(--ep-surface-subtle)");
  const cur = page.locator('[data-part=sidebar] a[aria-current="page"]').first();
  const curCss = await cur.evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, bar: getComputedStyle(e, "::before").content }));
  expect(await rgbOf(page, curCss.bg)).toBe(await rgbOf(page, "var(--ep-surface-strong)"));
  expect(curCss.bar).toBe("none");
  const other = page.locator('[data-part=sidebar] nav a:not([aria-current="page"])').first();
  await other.hover();
  await page.waitForTimeout(250);
  expect(await rgbOf(page, await other.evaluate((e) => getComputedStyle(e).backgroundColor))).toBe(subtle);
  // Vòng mực có tương phản ít nhất 3 : 1 trên sidebar và canvas.
  await page.locator("body").click({ position: { x: 700, y: 400 } });
  await page.keyboard.press("Tab");
  for (let i = 0; i < 6 && !(await page.evaluate(() => !!document.activeElement?.closest("[data-part=sidebar]"))); i++) await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement!).boxShadow);
  expect(ring, "có vòng focus").not.toBe("none");
  const tools = await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const r = { onSurface: t.ratio(t.token("--ep-ink"), t.token("--ep-surface")), onCanvas: t.ratio(t.token("--ep-ink"), t.token("--ep-canvas")) }; t.done(); return r; })()`) as { onSurface: number; onCanvas: number };
  expect(tools.onSurface).toBeGreaterThanOrEqual(3);
  expect(tools.onCanvas).toBeGreaterThanOrEqual(3);
  const label = await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const el = document.querySelector("[data-part=sidebar] nav [class*=groupLabel]"); const fg = t.rgb(getComputedStyle(el).color); const bg = t.rgb(getComputedStyle(document.querySelector("[data-part=sidebar]")).backgroundColor); const r = t.ratio(fg, bg); t.done(); return r; })()`) as number;
  expect(label, "nhãn nhóm nav trên nền sidebar").toBeGreaterThanOrEqual(4.5);
});

test("preshell parity: nền ba vùng của PreShell và AppShell giống nhau, h1 không dịch chỗ khi phiên về", async ({ page, context }) => {
  mockOnly();
  await size(page, 1440);
  await asDemo(context, "student");
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await gate;
    await route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(sessionBody("STUDENT", { email: "sv.kha@edupilot.local" })) });
  });
  await page.goto("/chat");
  await expect(page.locator("[data-part=pre-shell] h1")).toBeVisible();
  const read = () => page.evaluate(() => {
    const bg = (sel: string) => getComputedStyle(document.querySelector(sel)!).backgroundColor;
    const r = document.querySelector("h1")!.getBoundingClientRect();
    return { body: bg("body"), side: bg("[data-part=sidebar]"), top: bg("[data-part=topbar]"), left: Math.round(r.left), top0: Math.round(r.top) };
  });
  const pre = await read();
  release();
  await expect(page.locator("[data-part=pre-shell]")).toHaveCount(0);
  await page.locator("[data-part=sidebar] nav").waitFor().catch(() => undefined);
  await page.locator("main:not([aria-busy]) h1").first().waitFor(); // màn nạp lười (next/dynamic): chờ tiêu đề của chính màn, không chỉ khung main
  const post = await read();
  expect([post.body, post.side, post.top]).toEqual([pre.body, pre.side, pre.top]);
  expect(Math.abs(post.left - pre.left), "h1 không dịch ngang").toBeLessThanOrEqual(2);
  expect(Math.abs(post.top0 - pre.top0), "h1 không dịch dọc").toBeLessThanOrEqual(2);
});

test("bottom nav + more sheet: thanh dưới nền surface + kẻ trên 1 px; bảng Thêm là lớp nổi (surface, shadow-popover, radius-lg), không phải Panel", async ({ page, context }) => {
  mockOnly();
  await asDemo(context, "student");
  await size(page, 375, 844);
  await page.goto("/");
  await page.locator("[data-part=bottom-nav]").waitFor();
  const nav = await page.locator("[data-part=bottom-nav]").evaluate((e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, bt: s.borderTopWidth, btc: s.borderTopColor }; });
  expect(await rgbOf(page, nav.bg)).toBe(await rgbOf(page, "var(--ep-surface)"));
  expect(nav.bt).toBe("1px");
  expect(await rgbOf(page, nav.btc)).toBe(await rgbOf(page, "var(--ep-rule)"));
  await page.locator("[data-part=bottom-nav]").getByRole("button", { name: "Thêm" }).click();
  const sheet = page.locator("dialog[open]");
  await expect(sheet).toBeVisible();
  const css = await sheet.evaluate((e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, sh: s.boxShadow, r: s.borderTopLeftRadius, panel: !!e.closest("[data-ep-panel]") || !!e.querySelector("[data-ep-panel]") }; });
  expect(await rgbOf(page, css.bg)).toBe(await rgbOf(page, "var(--ep-surface)"));
  expect(css.sh).not.toBe("none");
  expect(css.panel, "bảng Thêm không chứa Panel").toBe(false);
  for (const h of await sheet.locator("a").evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height))) expect(h, "mục ≥ 48 px").toBeGreaterThanOrEqual(48);
});

test("route access: số mục nav 10 / 13 / 16 / 7 theo vai; canOpen không đổi", async () => {
  const count = (r: DemoRole) => navFor(r === "student" ? "student" : r, true).flatMap((g) => g.items).length;
  expect([count("student"), count("ta"), count("teacher"), count("admin")]).toEqual([10, 13, 16, 7]);
});

// BUG-S9-01 (proposals sprint 9 #12): nhãn bản mô phỏng chỉ thuộc về bản D51, không được hiện ở màn thật.
test("demo label: phiên thật (có hoặc 0 lớp) không có nhãn 'Bản mô phỏng · dữ liệu giả'", async ({ page, context, browser }) => {
  mockOnly();
  const label = "Bản mô phỏng · dữ liệu giả";
  await asDemo(context, "teacher");
  await size(page, 1440);
  await page.goto("/");
  await expect(page.locator("[data-part=sidebar]")).toBeVisible();
  await expect(page.getByText(label)).toHaveCount(0);
  await size(page, 390);
  await expect(page.getByText(label)).toHaveCount(0);

  // sv-4 chưa vào lớp nào: vẫn là phiên THẬT (danh sách lớp rỗng) ⇒ không phải bản mô phỏng (DEF-MOB-14, P-11-150)
  const demoCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const demoPage = await demoCtx.newPage();
  await asDemo(demoCtx, "student", { person: "sv-4" });
  await demoPage.goto("/");
  await expect(demoPage.getByRole("button", { name: /^Chọn lớp, đang xem Chưa có lớp/ })).toBeVisible();
  await expect(demoPage.getByText(label)).toHaveCount(0);
  await demoCtx.close();
});

// M17 + M18 (techlead-ui 2026-11-25): mất mạng rồi bấm thanh đáy không được rời app sang trang lỗi của trình duyệt; dải chỉ một câu.
async function offlineAtHome(page: Page, context: Parameters<typeof asDemo>[0]) {
  await asDemo(context, "student");
  await size(page, 375, 800);
  await page.goto("/");
  await page.locator("main:not([aria-busy]) h1").first().waitFor();
  await context.setOffline(true);
}

test("M18: mất mạng — dải chỉ «Mất kết nối mạng.»", async ({ page, context }) => {
  mockOnly();
  await offlineAtHome(page, context);
  await expect(page.locator("[data-part=offline-banner] [role=status]")).toHaveText("Mất kết nối mạng.");
});

test("M17: mất mạng — bấm thanh đáy giữ trang hiện tại; có mạng lại thì điều hướng được", async ({ page, context }) => {
  mockOnly();
  await offlineAtHome(page, context);
  const banner = page.locator("[data-part=offline-banner] [role=status]");
  await expect(banner).toBeVisible();
  await page.locator("[data-part=bottom-nav]").getByRole("link", { name: "Luyện đề" }).click();
  await page.waitForTimeout(1200);
  expect(page.url()).not.toMatch(/^chrome-error:/);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.locator("main")).toBeVisible(); // trang lỗi của trình duyệt không có <main>
  await expect(banner).toBeVisible();
  await context.setOffline(false);
  await expect(banner).toHaveCount(0, { timeout: 5000 });
  await page.locator("[data-part=bottom-nav]").getByRole("link", { name: "Luyện đề" }).click();
  await expect(page).toHaveURL(/\/practice/);
});

import { expect, test, type Page } from "@playwright/test";
import { panelViolations as violations } from "./support/panels";
import { loadAudit, runAudit } from "./support/audit";
import { asDemo } from "./support/session";
import { COURSE, err, json } from "./support/cal-fixtures";

// US-P5-04: `/students` THẬT. Gateway giả theo hợp đồng thật `GET /courses/{id}/students`; `calls` ghi query để kiểm tìm / lọc / con trỏ.
const stu = (i: number, over: Record<string, unknown> = {}) => ({
  student: { id: `00000000-0000-7000-8000-00000000d${String(i).padStart(3, "0")}`, full_name: `Sinh Viên ${String(i).padStart(3, "0")}`, student_code: `B22DCCN${100 + i}` },
  attendance: { recorded: 9, present: 6, late: 1, excused: 0, absent: 2 },
  participation: { speak_count: 2, points_total: "0.50" },
  study: { minutes_7d: 45, tracked: true },
  activity: { asks_last_week: 3, posts_last_week: 0 },
  risk: { level: "NONE", computed_at: "2026-10-12T19:00:00Z" },
  ...over,
});

type Api = { calls: URLSearchParams[] };
async function open(page: Page, handler: (q: URLSearchParams) => unknown | null, url = "/students"): Promise<Api> {
  const api: Api = { calls: [] };
  await page.route(`**/api/v1/courses/${COURSE}/students**`, (r) => {
    const q = new URL(r.request().url()).searchParams;
    api.calls.push(q);
    const body = handler(q);
    return body === null ? r.fulfill(err(500, "INTERNAL")) : r.fulfill(json(body));
  });
  await page.goto(url);
  return api;
}
const pageOf = (items: unknown[], next: string | null = null, total = items.length) => ({ items, next_cursor: next, total });
const rows = (page: Page) => page.locator("[role=row], tr").filter({ has: page.getByText(/Sinh Viên \d+/) });

test.beforeEach(async ({ context }) => {
  await asDemo(context, "teacher");
});

test("students list filters search keep state: cột đúng định dạng, chip + ô tìm đi vào URL và còn khi quay lại từ hồ sơ", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const list = [stu(1, { risk: { level: "AT_RISK", computed_at: "2026-10-12T19:00:00Z" } }), stu(2, { risk: { level: "WATCH", computed_at: "2026-10-12T19:00:00Z" } }), stu(3, { study: { minutes_7d: 0, tracked: false }, attendance: { recorded: 0, present: 0, late: 0, excused: 0, absent: 0 } })];
  const api = await open(page, () => pageOf(list));
  await expect(page.getByRole("heading", { name: "Sinh viên" })).toBeVisible();
  await expect(page.getByText("3 sinh viên")).toBeVisible();
  const r1 = page.getByRole("row", { name: /Sinh Viên 001/ });
  await expect(r1).toContainText("Vắng 2/9");
  for (const [i, label, value] of [[2, "Phát biểu", "2"], [3, "Điểm cộng", "+0,50"], [4, "Phút học", "45"], [5, "Câu hỏi", "3"]] as const) {
    await expect(page.getByRole("columnheader").nth(i)).toHaveText(label);
    await expect(r1.locator("td").nth(i)).toHaveText(value);
  }
  await expect(r1).toContainText("Cần chú ý");
  await expect(page.getByRole("row", { name: /Sinh Viên 002/ })).toContainText("Theo dõi");
  const r3 = page.getByRole("row", { name: /Sinh Viên 003/ });
  await expect(r3).toContainText("—"); // chưa ghi buổi nào / không đo thời gian
  await expect(r3).not.toContainText("Cần chú ý");
  await expect(page.getByRole("columnheader", { name: "Điểm", exact: true })).toHaveCount(0); // điểm sổ thuộc P6
  await expect(page.getByRole("columnheader", { name: "Điểm cộng", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Điểm giảm" })).toHaveCount(0);
  expect(api.calls[0].get("limit")).toBe("100");

  await page.getByRole("button", { name: "Cần chú ý" }).click();
  await expect(page).toHaveURL(/filter=attention/);
  await expect.poll(() => api.calls.at(-1)?.get("filter")).toBe("attention");
  await page.getByPlaceholder("Tìm theo tên hoặc MSSV").fill("van an");
  await expect.poll(() => api.calls.at(-1)?.get("q")).toBe("van an");
  await expect(page).toHaveURL(/q=van\+an|q=van%20an/);

  await page.getByRole("row", { name: /Sinh Viên 001/ }).click();
  await expect(page).toHaveURL(/\/students\/00000000-0000-7000-8000-00000000d001$/);
  await page.goBack();
  await expect(page.getByPlaceholder("Tìm theo tên hoặc MSSV")).toHaveValue("van an");
  await expect(page.getByRole("button", { name: "Cần chú ý", pressed: true })).toBeVisible();
});

test("students S10-1/2: phân biệt 0 và không đo, số canh phải; chip cách ô tìm 12 px", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo cột và khoảng cách ở 1440");
  const zero = { participation: { speak_count: 0, points_total: "0.00" }, study: { minutes_7d: 0, tracked: true }, activity: { asks_last_week: 0, posts_last_week: 9 } };
  await open(page, () => pageOf([stu(1, zero), stu(2, { study: { minutes_7d: 45, tracked: false } })]));
  const first = page.getByRole("row", { name: /Sinh Viên 001/ });
  for (const i of [2, 3, 4, 5]) {
    await expect(first.locator("td").nth(i)).toHaveText("0");
    await expect(first.locator("td").nth(i)).toHaveCSS("text-align", "right");
  }
  await expect(page.getByRole("row", { name: /Sinh Viên 002/ }).locator("td").nth(4)).toHaveText("—");
  await expect(page.getByRole("columnheader", { name: "Phút học" }).locator("span")).toHaveAttribute("title", "7 ngày gần nhất");
  await expect(page.getByRole("columnheader", { name: "Câu hỏi" }).locator("span")).toHaveAttribute("title", "Tuần trước");
  await expect(page.getByRole("columnheader", { name: "Bài đăng", exact: true })).toHaveCount(0);
  const search = await page.getByPlaceholder("Tìm theo tên hoặc MSSV").boundingBox();
  const chips = await page.getByRole("group", { name: "Lọc nhanh" }).boundingBox();
  expect(chips!.x - search!.x - search!.width).toBeCloseTo(12, 0);
});

test("students deep link filter: ?filter= từ Hôm nay bật chip tương ứng và gọi API với bộ lọc đó", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const api = await open(page, () => pageOf([stu(1, { risk: { level: "AT_RISK", computed_at: null } })]), "/students?filter=attention");
  await expect(page.getByRole("button", { name: "Cần chú ý", pressed: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Vắng nhiều", pressed: false })).toBeVisible();
  expect(api.calls[0].get("filter")).toBe("attention");
});

test("students states: lỗi có Thử lại; rỗng khi lọc có Bỏ lọc; lớp chưa có sinh viên", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  await open(page, (q) => {
    if (++n === 1) return null;
    return q.get("filter") ? pageOf([]) : pageOf([stu(1)]);
  });
  const retry = page.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByRole("row", { name: /Sinh Viên 001/ })).toBeVisible();
  await page.getByRole("button", { name: "Vắng nhiều" }).click();
  await expect(page.getByText("Không có sinh viên nào khớp")).toBeVisible();
  await page.getByRole("button", { name: "Bỏ lọc" }).click();
  await expect(page.getByRole("row", { name: /Sinh Viên 001/ })).toBeVisible();
  await expect(page).not.toHaveURL(/filter=/);
});

// DEF-R5-17 (TC-PE04-50, TC-PU06-18): bảng ảo hoá ở 390 px cuộn ngang trong khung riêng ⇒ khung đó phải mang data-scroll-x (AUDIT 1.5 không tính là chữ bị cắt).
test("students virtual mobile: khung cuộn ngang của bảng ảo hoá có data-scroll-x, AUDIT cut rỗng", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "đo ở 390 px");
  await open(page, () => pageOf(Array.from({ length: 12 }, (_, i) => stu(i + 1)), null, 12));
  await expect(page.getByText("12 sinh viên")).toBeVisible();
  const scroller = page.locator("[data-part=virtual-page]");
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(scroller).toHaveAttribute("data-scroll-x", "");
  const { AUDIT_SRC } = await loadAudit();
  const a = await runAudit(page, AUDIT_SRC);
  expect(a.ox).toBe(0);
  expect(a.cut).toEqual([]);
});

test("students virtual cursor: 1.000 dòng chỉ dựng phần nhìn thấy, cuộn tới đáy xin trang kế bằng con trỏ", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const all = Array.from({ length: 250 }, (_, i) => stu(i + 1));
  const api = await open(page, (q) => {
    const from = q.get("cursor") ? Number(q.get("cursor")) : 0;
    const items = all.slice(from, from + 100);
    return pageOf(items, from + 100 < all.length ? String(from + 100) : null, all.length);
  });
  await expect(page.getByText("250 sinh viên")).toBeVisible();
  expect(await rows(page).count()).toBeLessThan(60); // ảo hoá: không dựng đủ 100 dòng
  const scroller = page.locator("[data-part=virtual-page]");
  await scroller.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight));
  await expect.poll(() => api.calls.map((c) => c.get("cursor"))).toContain("100");
  await expect
    .poll(async () => {
      await scroller.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight)); // trang mới dựng xong thì đáy dịch xuống
      return api.calls.map((c) => c.get("cursor"));
    })
    .toContain("200");
});

test("K6/K8: đổi chiều cao và thay cùng số dòng bằng bộ lọc; con trỏ cũ vẫn tải đúng trang mới", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo hai bề rộng trong một ngữ cảnh");
  await page.setViewportSize({ width: 1440, height: 700 });
  const api = await open(page, (q) => {
    const start = q.get("filter") ? 100 : 0;
    return q.get("cursor") ? pageOf([stu(start + 31)]) : pageOf(Array.from({ length: 30 }, (_, i) => stu(start + i + 1)), "c2", 31);
  });
  const table = page.locator("[data-part=virtual-page]");
  const exhaust = () => table.evaluate(e => window.scrollBy(0, e.getBoundingClientRect().bottom - innerHeight));
  await expect(table.getByRole("link", { name: /Sinh Viên 001/ })).toBeVisible();
  await exhaust();
  await expect.poll(() => api.calls.filter(q => q.get("cursor")).map(q => q.get("cursor"))).toEqual(["c2"]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewportSize({ width: 375, height: 700 });
  await page.getByRole("button", { name: "Vắng nhiều" }).click();
  await expect(table.getByRole("link", { name: /Sinh Viên 101/ })).toBeInViewport();
  await expect(table.getByRole("link", { name: /Sinh Viên 001/ })).toHaveCount(0);
  expect(api.calls.filter(q => q.get("cursor"))).toHaveLength(1);
  await exhaust();
  await expect.poll(() => api.calls.filter(q => q.get("cursor")).map(q => q.get("cursor"))).toEqual(["c2", "c2"]);
  await exhaust();
  await expect(table.getByRole("link", { name: /Sinh Viên 131/ })).toBeInViewport();
});

test("PR-03: tìm Sinh viên khi ở đáy rút bảng dài còn đúng hai dòng", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await open(page, (q) => pageOf(Array.from({ length: q.has("q") ? 2 : 100 }, (_, i) => stu(i + 1))));
  const frame = page.locator("[data-part=virtual-page]");
  await expect(frame.getByRole("link", { name: /^Sinh Viên 001\b/ })).toBeVisible();
  await frame.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight, behavior: "instant" }));
  await expect(frame.getByRole("link", { name: /^Sinh Viên 100\b/ })).toBeInViewport();
  const search = page.getByRole("searchbox");
  await search.evaluate((el) => (el as HTMLInputElement).focus({ preventScroll: true }));
  await page.keyboard.type("001");
  await expect(page).toHaveURL(/q=001/);
  await expect(frame.getByRole("link", { name: /^Sinh Viên 002\b/ })).toBeInViewport();
  await expect(frame.locator("[data-index]")).toHaveCount(2);
  await expect.poll(() => frame.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(150);
});

test("PR-03: giữ scrollY của trang Sinh viên khi bảng ảo gắn sau lúc cuộn", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await page.addInitScript(() => {
    const read = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      // Cuộn ở ranh giới React đã render nhưng bảng chưa đăng ký bộ theo dõi cuộn.
      if (this.matches('[data-part="virtual-page"] tbody')) {
        Element.prototype.getBoundingClientRect = read;
        window.scrollTo(0, 220);
        document.documentElement.dataset.pr03ScrollAtAttach = String(window.scrollY);
      }
      return read.call(this);
    };
  });
  await open(page, () => pageOf(Array.from({ length: 100 }, (_, i) => stu(i + 1))));
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-pr03-scroll-at-attach", "220");
  await expect.poll(() => page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(window.scrollY)))))).toBe(220);
});

test("K4/K6: mở sinh viên dòng 60 bằng Enter, quay lại đúng dòng và vị trí", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  await open(page, () => pageOf(Array.from({ length: 100 }, (_, i) => stu(i + 1))));
  const table = page.locator("[data-part=virtual-page]");
  await expect(table.getByRole("row", { name: /Sinh Viên 001/ })).toBeVisible();
  await table.locator("tbody").evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top + 59 * 48 - 120));
  const target = table.getByRole("link", { name: /Sinh Viên 060/ });
  await expect(target).toBeInViewport();
  await target.evaluate((e: HTMLAnchorElement) => e.focus({ preventScroll: true }));
  const where = (await target.boundingBox())!.y;
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/students\/00000000-0000-7000-8000-00000000d060$/);
  await page.goBack();
  await expect(target).toBeInViewport();
  await expect.poll(async () => Math.abs((await target.boundingBox())!.y - where)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => Object.hasOwn(history.state ?? {}, "eduTableAnchor"))).toBe(false);
});

test("PR-03: Tab thật tới link sinh viên, phím mũi tên chuyển focus sang link liền kề", async ({ page, browserName }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await open(page, () => pageOf(Array.from({ length: 3 }, (_, i) => stu(i + 1))));
  const grid = page.getByRole("grid");
  const link = (n: string) => grid.getByRole("link", { name: new RegExp(`^Sinh Viên ${n}\\b`) });
  await expect(link("001")).toBeVisible();
  await page.getByRole("button", { name: "Ít hoạt động" }).focus();
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(link("001")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(link("002")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(link("001")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/students\/00000000-0000-7000-8000-00000000d001$/);
});

for (const gesture of ["wheel", "touchstart", "pointerdown", "keydown"] as const) {
  test(`PR-03: ${gesture} dừng khôi phục Back và không khôi phục lại khi danh sách đổi`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo ở 375");
    await page.setViewportSize({ width: 375, height: 900 });
    await page.addInitScript((gesture) => {
      const scrollTo = window.scrollTo.bind(window);
      const probe = window as Window & { __armed?: boolean; __writes?: number };
      window.scrollTo = (...args: [ScrollToOptions?] | [number, number]) => {
        if (typeof args[0] === "number") scrollTo(args[0], args[1]!);
        else scrollTo(args[0]);
        if (!probe.__armed || location.pathname !== "/students" || typeof args[0] !== "object" || args[0].behavior !== "instant") return;
        probe.__writes = (probe.__writes ?? 0) + 1;
        if (probe.__writes === 1) {
          const event = gesture === "keydown"
            ? new KeyboardEvent(gesture, { key: "PageDown", bubbles: true })
            : new Event(gesture, { bubbles: true });
          document.body.dispatchEvent(event);
          window.scrollBy({ top: 240, behavior: "instant" });
        }
      };
    }, gesture);
    await open(page, (q) => pageOf(Array.from({ length: q.get("filter") ? 30 : 100 }, (_, i) => stu(i + 1))));
    const target = page.getByRole("link", { name: /^Sinh Viên 060\b/ });
    const first = page.getByRole("link", { name: /^Sinh Viên 001\b/ });
    await expect(first).toBeVisible();
    await page.getByRole("grid").locator("tbody").evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top + 59 * 48 - 120));
    await expect(target).toBeInViewport();
    await target.evaluate(el => (el as HTMLElement).focus({ preventScroll: true }));
    await page.evaluate(() => { history.scrollRestoration = "manual"; history.replaceState({ ...history.state, pr03Sentinel: true }, ""); });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/students\/00000000-0000-7000-8000-00000000d060$/);
    await page.evaluate(() => { (window as Window & { __armed?: boolean }).__armed = true; });
    await page.goBack();
    const readProbe = () => page.evaluate(() => ({ writes: (window as Window & { __writes?: number }).__writes, anchor: Boolean(history.state?.eduTableAnchor), sentinel: history.state?.pr03Sentinel }));
    await expect.poll(readProbe).toEqual({ writes: 1, anchor: false, sentinel: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    const filter = page.getByRole("button", { name: "Vắng nhiều" });
    await filter.click();
    await expect(page.getByText("30 sinh viên")).toBeVisible();
    await filter.click();
    await expect(page.getByText("100 sinh viên")).toBeVisible();
    await expect(first).toBeInViewport();
    expect((await readProbe()).writes).toBe(1);
    await page.reload();
    await expect(first).toBeInViewport();
  });
}

test("PR-03: Back không quét trang tìm neo thiếu, cũng không nhảy tới neo khi cuộn tải trang sau", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const api = await open(page, (q) => q.has("cursor")
    ? pageOf(Array.from({ length: 20 }, (_, i) => stu(i + 101)), null, 120)
    : pageOf(Array.from({ length: 100 }, (_, i) => stu(i + 1)), "next", 120));
  const first = page.getByRole("link", { name: /^Sinh Viên 001\b/ });
  await expect(first).toBeVisible();
  await page.evaluate((missingId) => {
    const replace = history.replaceState;
    history.replaceState = (state, title, url) => {
      if (!state?.eduTableAnchor) return replace.call(history, state, title, url);
      // Mô phỏng ID đã mở trước đó nay chỉ có ở trang hai, ngay khi lưu neo trước điều hướng.
      history.replaceState = replace;
      replace.call(history, { ...state, eduTableAnchor: { ...state.eduTableAnchor, key: missingId } }, title, url);
    };
  }, stu(105).student.id);
  await first.click();
  await expect(page).toHaveURL(/\/students\/00000000-0000-7000-8000-00000000d001$/);
  await page.goBack();
  await expect(first).toBeInViewport();
  await expect.poll(() => page.evaluate(() => history.state?.eduTableAnchor)).toBeUndefined();
  expect(api.calls.filter((q) => q.has("cursor"))).toHaveLength(0);
  const grid = page.getByRole("grid");
  await grid.locator("tbody").evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight, behavior: "instant" }));
  await expect.poll(() => api.calls.filter((q) => q.has("cursor")).length).toBe(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(first).toBeInViewport();
});

test("students no real class: không còn màn mô phỏng (AC10), chưa có lớp → câu rỗng và không gọi API sinh viên", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const calls: string[] = [];
  await page.route("**/api/v1/me/courses**", (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: json({}).headers }) : r.fulfill(json({ items: [], next_cursor: null }))));
  await page.route(`**/api/v1/courses/**/students**`, (r) => { calls.push(r.request().url()); return r.fulfill(json(pageOf([]))); });
  await page.goto("/students");
  await expect(page.getByRole("heading", { name: "Sinh viên" })).toBeVisible();
  await expect(page.getByText("Chưa có lớp nào")).toBeVisible();
  expect(calls).toEqual([]);
});

// ===== US-P5-05: hồ sơ 360 thật =====
const SUB = "00000000-0000-7000-8000-0000000000a0"; // `sub` của JWT giả (support/session.ts)
const UID = "00000000-0000-7000-8000-00000000d001";
const profileBody = (over: Record<string, unknown> = {}) => ({
  student: { id: UID, full_name: "Sinh Viên 001", student_code: "B22DCCN101", joined_at: "2026-09-01T00:00:00Z" },
  risk: { level: "AT_RISK", sentence: "Cần chú ý: vắng 3/4 buổi trong 2 tuần gần nhất; học trên EduPilot khoảng 20 phút mỗi tuần.", reasons: [{ code: "ATTENDANCE_LOW", text: "vắng 3/4 buổi trong 2 tuần gần nhất" }], computed_at: "2026-10-12T19:00:00Z" },
  attendance: { recorded: 9, present: 6, late: 1, excused: 0, absent: 2 },
  participation: { speak_count: 2, points_total: "0.50" },
  study: { minutes_7d: 45, tracked: true, weeks: Array.from({ length: 8 }, (_, i) => ({ week_start: `2026-08-${String(17 + i * 7).padStart(2, "0")}`, minutes: 20 + i * 5 })) },
  activity: { asks_last_week: 3, posts_last_week: 1 },
  ...over,
});
const obs = (i: number, over: Record<string, unknown> = {}) => ({ id: `00000000-0000-7000-8000-00000000e00${i}`, author: { id: SUB, full_name: "Giảng viên" }, kind: "NOTE", tags: [], body: `Ghi chú ${i}`, ai_edited: false, version: 1, created_at: "2026-10-10T03:00:00Z", updated_at: "2026-10-10T03:00:00Z", ...over });

type Call = { method: string; path: string; body: string; key: string | null };
type PApi = { calls: Call[]; count: (m: string, tail: string) => number };
async function profileApi(page: Page, h: Record<string, (c: Call) => unknown> = {}): Promise<PApi> {
  const calls: Call[] = [];
  const notes = [obs(1)];
  await page.route(`**/api/v1/courses/${COURSE}/students/${UID}/**`, (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    const path = new URL(req.url()).pathname.replace(`/api/v1/courses/${COURSE}/students/${UID}`, "");
    const c: Call = { method: req.method(), path, body: req.postData() ?? "", key: req.headers()["idempotency-key"] ?? null };
    calls.push(c);
    const custom = h[`${c.method} ${path.split("?")[0].replace(/(\/observations)\/[0-9a-f-]{36}$/, "$1")}`];
    if (custom) {
      const out = custom(c);
      if (out === null) return r.fulfill(err(500, "INTERNAL"));
      if (out !== undefined) return r.fulfill(out as never);
    }
    if (path.startsWith("/profile")) return r.fulfill(json(profileBody()));
    if (path.startsWith("/attendance")) return r.fulfill(json({ items: [{ session: { id: "00000000-0000-7000-8000-0000000005a1", session_no: 3, starts_at: "2026-10-07T02:00:00Z" }, status: "ABSENT", note: "Ốm" }], next_cursor: null }));
    if (c.method === "GET" && path.startsWith("/observations")) return r.fulfill(json({ items: notes, next_cursor: null }));
    if (c.method === "POST" && path.startsWith("/observations")) { const b = JSON.parse(c.body) as Record<string, unknown>; const n = obs(notes.length + 1, { ...b, id: `00000000-0000-7000-8000-00000000e00${notes.length + 1}` }); notes.unshift(n); return r.fulfill(json(n, 201)); }
    if (c.method === "PUT") { const b = JSON.parse(c.body) as { body: string }; notes[0] = { ...notes[0], body: b.body, version: 2 }; return r.fulfill(json(notes[0])); }
    if (path.startsWith("/ai-summary")) return r.fulfill(json({ draft: { summary: "Sinh viên đi học chưa đều.", strengths: ["Hay phát biểu"], concerns: ["Vắng nhiều"], suggestions: ["Nhắn riêng hỏi lý do"] } }));
    if (path.startsWith("/outreach")) return r.fulfill(json({ ticket: { id: "00000000-0000-7000-8000-0000000007a1", kind: "TEACHER_OUTREACH", status: "ANSWERED", created_at: "2026-10-14T03:00:00Z" } }, 201));
    return r.fulfill(err(404, "NOT_FOUND"));
  });
  return { calls, count: (m, tail) => calls.filter((c) => c.method === m && c.path.startsWith(tail)).length };
}

test("profile tabs and header: tên, MSSV, lớp, câu nhận định, hai hành động phụ; năm tab", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await profileApi(page);
  await page.goto(`/students/${UID}`);
  await expect(page.getByRole("heading", { name: "Sinh Viên 001" })).toBeVisible();
  await expect(page.getByText(/B22DCCN101/)).toBeVisible();
  await expect(page.getByText(/^Cần chú ý: vắng 3\/4 buổi/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm ghi chú" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhắn sinh viên" })).toBeVisible();
  await expect(page.locator("main .ep-btn[data-variant=primary], main button[data-variant=primary]")).toHaveCount(0);
  for (const t of ["Tổng quan", "Chuyên cần", "Điểm", "Hoạt động học", "Ghi chú"]) await expect(page.getByRole("tab", { name: t })).toBeVisible();
  await expect(page.getByText("Có mặt 7/9 buổi, vắng 2; 2 lần phát biểu; tuần này học 45 phút.")).toBeVisible();
  await page.getByRole("tab", { name: "Chuyên cần" }).click();
  await expect(page.getByRole("row", { name: /Buổi 3.*Vắng.*Ốm/ })).toBeVisible();
  await page.getByRole("tab", { name: "Điểm" }).click();
  await expect(page.getByText("Lớp chưa có công thức điểm đã xác nhận")).toBeVisible();
  await expect(page.getByRole("link", { name: "Xác nhận công thức" })).toBeVisible();
  await page.getByRole("tab", { name: "Hoạt động học" }).click();
  await expect(page.getByText("1 bài đăng").or(page.getByText("Bài đăng tuần trước"))).toBeVisible();
});

test("profile chuyên cần 61 buổi: «Tải thêm» nạp hết, không trùng (L25)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await profileApi(page);
  const all = Array.from({ length: 61 }, (_, i) => ({ session: { id: `00000000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`, session_no: i + 1, starts_at: "2026-10-07T02:00:00Z" }, status: "PRESENT", note: null }));
  await page.route(`**/api/v1/courses/${COURSE}/students/${UID}/attendance**`, (r) => {
    const q = new URL(r.request().url()).searchParams;
    const at = Number(q.get("cursor") ?? 0), end = at + Number(q.get("limit"));
    return r.fulfill(json({ items: all.slice(at, end), next_cursor: end < all.length ? String(end) : null }));
  });
  await page.goto(`/students/${UID}`);
  await page.getByRole("tab", { name: "Chuyên cần" }).click();
  const rows = page.getByRole("table", { name: /^Chuyên cần của/ }).locator("tbody tr");
  await expect(rows).toHaveCount(50);
  await page.getByRole("button", { name: "Tải thêm" }).click();
  await expect(rows).toHaveCount(61);
  await expect(page.getByRole("button", { name: "Tải thêm" })).toHaveCount(0);
});

test("profile no kpi cards: tab Tổng quan là một đoạn chữ + danh sách term/value, không thẻ số liệu", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await profileApi(page);
  await page.goto(`/students/${UID}`);
  await expect(page.getByRole("tab", { name: "Tổng quan", selected: true })).toBeVisible();
  await expect(page.locator("main dl")).toHaveCount(1);
  await expect(page.locator("main [class*=kpi], main [data-part=kpi]")).toHaveCount(0);
});

test("profile panels per tab: mỗi tab đúng một Panel, không lồng, không nhiều chữ đậm (#29, chuyển từ panels.spec)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await profileApi(page);
  await page.goto(`/students/${UID}`);
  await page.locator("main [data-ep-panel]:visible").first().waitFor();
  for (const tab of ["Tổng quan", "Chuyên cần", "Điểm", "Hoạt động học", "Ghi chú"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(250);
    expect(await violations(page), tab).toMatchObject({ panels: 1, nest: 0, title: 0, strongMax: 0 });
  }
});

test("profile open three times three requests: mỗi lần mở trang đúng MỘT request, không tự gọi lại", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const api = await profileApi(page);
  for (let i = 0; i < 3; i++) {
    await page.goto(`/students/${UID}`);
    await expect(page.getByRole("heading", { name: "Sinh Viên 001" })).toBeVisible();
    await page.getByRole("tab", { name: "Chuyên cần" }).click(); // đổi tab không gọi lại hồ sơ
    await page.getByRole("tab", { name: "Tổng quan" }).click();
    await page.evaluate(() => window.dispatchEvent(new Event("focus"))); // đổi cửa sổ không gọi lại
  }
  expect(api.count("GET", "/profile")).toBe(3);
});

test("profile states and offline error: lỗi nói dữ liệu không mất, có Thử lại; sau đó tải được", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  const api = await profileApi(page, { "GET /profile": () => (++n === 1 ? null : undefined) });
  await page.goto(`/students/${UID}`);
  await expect(page.getByText(/không bị mất/)).toBeVisible();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: "Sinh Viên 001" })).toBeVisible();
  expect(api.count("GET", "/profile")).toBe(2);
});

test("observation draft survives offline: lưu lỗi mạng giữ chữ trong ô và báo; lưu lại được", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  const api = await profileApi(page, { "POST /observations": () => (++n === 1 ? null : undefined) });
  await page.goto(`/students/${UID}`);
  await page.getByRole("tab", { name: "Ghi chú" }).click();
  const box = page.getByLabel("Ghi chú mới");
  await box.fill("Hay đến muộn buổi sáng");
  await page.getByRole("button", { name: "Lưu ghi chú" }).click();
  await expect(page.getByText(/Chữ của bạn vẫn còn trong ô/)).toBeVisible();
  await expect(box).toHaveValue("Hay đến muộn buổi sáng");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(box).toHaveValue("");
  await expect(page.locator("[data-part=observation]").first()).toContainText("Hay đến muộn buổi sáng");
  expect(api.count("POST", "/observations")).toBe(2);
});

test("observation conflict: sửa đồng thời → hiện bản của người kia, Giữ bản của tôi gửi lại với version mới", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  const api = await profileApi(page, {
    "PUT /observations": (c) => {
      if (++n > 1) return undefined;
      void c;
      return { status: 409, contentType: "application/json", headers: json({}).headers, body: JSON.stringify({ code: "VERSION_CONFLICT", message: "m", trace_id: "a".repeat(32), details: { current_version: 5, current: obs(1, { author: { id: "x", full_name: "Trợ giảng Lan" }, body: "Bản của Lan", version: 5 }) } }) };
    },
  });
  await page.goto(`/students/${UID}`);
  await page.getByRole("tab", { name: "Ghi chú" }).click();
  await page.locator("[data-part=observation]").first().getByRole("button", { name: "Sửa" }).click();
  await page.getByLabel("Sửa ghi chú").fill("Bản của tôi");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(/Trợ giảng Lan vừa sửa/)).toContainText("Bản của Lan");
  await page.getByRole("button", { name: "Giữ bản của tôi" }).click();
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect.poll(() => api.calls.filter((c) => c.method === "PUT").map((c) => (JSON.parse(c.body) as { version: number }).version)).toEqual([1, 5]);
});

test("ai summary edit then save: bản nháp có nhãn AI, sửa rồi mới lưu; ai_edited đúng; lỗi AI có Thử lại và không mất ghi chú đang gõ", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  const api = await profileApi(page, {
    "POST /ai-summary": () => (++n === 1 ? { status: 503, contentType: "application/json", headers: json({}).headers, body: JSON.stringify({ code: "LLM_UNAVAILABLE", message: "m", trace_id: "a".repeat(32) }) } : undefined),
  });
  await page.goto(`/students/${UID}`);
  await page.getByRole("tab", { name: "Ghi chú" }).click();
  await page.getByLabel("Ghi chú mới").fill("Đang gõ dở");
  await page.getByRole("button", { name: "Soạn nhận xét tổng hợp" }).click();
  await expect(page.getByText("Chưa soạn được nhận xét. Thử lại.")).toBeVisible();
  await expect(page.getByLabel("Ghi chú mới")).toHaveValue("Đang gõ dở");
  await page.getByRole("button", { name: "Thử lại" }).click();
  const draft = page.getByLabel("Nhận xét tổng hợp (bản nháp AI)");
  await expect(draft).toHaveValue(/Sinh viên đi học chưa đều\./);
  expect(api.calls.some((c) => c.method === "POST" && c.path.startsWith("/observations"))).toBe(false); // chưa lưu
  await draft.fill("Đã sửa bởi tôi");
  await page.getByRole("button", { name: "Lưu nhận xét" }).click();
  await expect.poll(() => api.calls.find((c) => c.method === "POST" && c.path.startsWith("/observations"))?.body).toContain('"ai_edited":true');
  expect(JSON.parse(api.calls.find((c) => c.method === "POST" && c.path.startsWith("/observations"))!.body)).toMatchObject({ kind: "AI_SUMMARY", body: "Đã sửa bởi tôi", ai_edited: true });
  await expect(page.locator("[data-part=observation]").first()).toContainText("Nhận xét tổng hợp · Đã sửa bởi giảng viên");
});

test("outreach reaches student chat: gửi một tin với Idempotency-Key; lỗi mạng giữ chữ và gửi lại dùng cùng khoá", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  let n = 0;
  const api = await profileApi(page, { "POST /outreach": () => (++n === 1 ? null : undefined) });
  await page.goto(`/students/${UID}`);
  await page.getByRole("button", { name: "Nhắn sinh viên" }).click();
  const box = page.getByLabel("Tin nhắn tới Sinh Viên 001");
  await box.fill("Em ghé gặp thầy nhé.");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByText("Chưa gửi được tin.")).toBeVisible();
  await expect(box).toHaveValue("Em ghé gặp thầy nhé.");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Đã gửi tin tới Sinh Viên 001")).toBeVisible();
  const posts = api.calls.filter((c) => c.method === "POST" && c.path.startsWith("/outreach"));
  expect(posts).toHaveLength(2);
  expect(posts[0].key).toBeTruthy();
  expect(posts[1].key).toBe(posts[0].key);
  expect(JSON.parse(posts[1].body)).toEqual({ body: "Em ghé gặp thầy nhé." });
});

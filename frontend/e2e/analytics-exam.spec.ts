import { expect, test, type Page } from "@playwright/test";
import { asJwt } from "./support/session";
import { COURSE, fail, insightsApi, ok, REPORT } from "./support/insights-fixtures";

const E1 = "00000000-0000-7000-8000-0000000000e1";
const E2 = "00000000-0000-7000-8000-0000000000e2";
const S1 = "00000000-0000-7000-8000-0000000000f1";
const TREND = [
  { exam_id: E1, title: "Tuần 1", opens_at: "2026-11-02T02:00:00Z", submissions: 6, pass_rate: "0.50", mean: "5.83", median: "5.50" },
  { exam_id: E2, title: "Tuần 2", opens_at: "2026-11-09T02:00:00Z", submissions: 4, pass_rate: "0.75", mean: "7.50", median: "7.00" },
];
const overview = (examId: string) => ({
  scope: "exam", exams: [{ id: examId, title: examId === E1 ? "Tuần 1" : "Tuần 2", opens_at: "2026-11-09T02:00:00Z", max_score: "10.00" }], submissions: examId === E1 ? 6 : 4,
  pass_rate: examId === E1 ? "0.50" : "0.75", mean: examId === E1 ? "5.83" : "7.50", median: examId === E1 ? "5.50" : "7.00",
  distribution: Array.from({ length: 10 }, (_, i) => ({ from: `${i}.00`, to: `${i + 1}.00`, count: i === 7 ? 3 : i === 5 ? 1 : 0 })),
});
const HARD = [
  { item_id: "00000000-0000-7000-8000-0000000000a1", exam_id: E2, position: 1, type: "MCQ", title: "Bắt tay TCP", topic: "Bắt tay ba bước TCP", attempts: 4, wrong_rate: "0.7500", ce_rate: null },
  { item_id: "00000000-0000-7000-8000-0000000000a2", exam_id: E2, position: 2, type: "CODE", title: "Cài đặt socket", topic: "", attempts: 4, wrong_rate: "0.5000", ce_rate: "0.2500" },
];
const DECL = [{ student_id: S1, name: "Sinh Viên 04", student_code: "B21DCCN004", scores: [{ exam_id: E1, title: "B2", score: "9.00" }, { exam_id: E2, title: "B3", score: "7.00" }, { exam_id: E2, title: "B4", score: "5.00" }] }];

type Mock = { trend?: unknown; compare?: unknown[]; latest?: unknown | null; courses?: (typeof COURSE)[]; overviewHandler?: Parameters<Page["route"]>[1]; hardHandler?: Parameters<Page["route"]>[1] };
const hardView = (page: Page) => page.getByRole("table", { name: "Câu sai nhiều nhất", exact: true }).or(page.getByRole("list", { name: "Câu sai nhiều nhất", exact: true }));

async function open(page: Page, m: Mock = {}) {
  await asJwt(page, "TEACHER");
  await insightsApi(page, { latest: m.latest === undefined ? REPORT : m.latest });
  if (m.courses) await page.route("**/api/v1/me/courses**", (r) => ok(r, { items: m.courses!.map((course) => ({ course, role_in_course: "TEACHER", enrollment_status: "ACTIVE" })), next_cursor: null }));
  const base = "**/api/v1/courses/*/analytics/exams";
  await page.route(`${base}/trend`, (r) => ok(r, { items: m.trend ?? TREND }));
  await page.route(`${base}/overview**`, m.overviewHandler ?? ((r) => ok(r, overview(new URL(r.request().url()).searchParams.get("exam_id") ?? E2))));
  await page.route(`${base}/hard-items**`, m.hardHandler ?? ((r) => ok(r, { items: HARD, next_cursor: null })));
  await page.route(`${base}/declining**`, (r) => ok(r, { items: DECL, next_cursor: null }));
  await page.route("**/api/v1/analytics/exams/compare", (r) => ok(r, { items: m.compare ?? [] }));
  await page.goto("/analytics");
}

test("Điểm thi: bài mới nhất, một dòng chữ, phân bố, xu hướng, câu sai, điểm đang giảm (AC1, AC5)", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Trung bình 7,5 · trung vị 7 · đạt 75% · 4 bài nộp")).toBeVisible();
  await expect(page.getByRole("figure", { name: "Phân bố điểm" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Xu hướng qua các bài thi" })).toBeVisible();
  await expect(hardView(page).getByText("Bài code")).toBeVisible();
  await expect(hardView(page).getByText("75%")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sinh Viên 04" })).toHaveAttribute("href", `/students/${S1}`);
  await expect(page.getByText("9 → 7 → 5")).toBeVisible();
});

test("chọn bài khác gọi lại overview với exam_id (AC1)", async ({ page }) => {
  const asked: string[] = [];
  await open(page, { overviewHandler: (r) => { asked.push(r.request().url()); return ok(r, overview(new URL(r.request().url()).searchParams.get("exam_id") ?? E2)); } });
  await page.locator("main").getByLabel("Bài thi", { exact: true }).selectOption(E1);
  await expect(page.getByText("Trung bình 5,83 · trung vị 5,5 · đạt 50% · 6 bài nộp")).toBeVisible();
  expect(asked.some((u) => u.includes(`exam_id=${E1}`))).toBe(true);
});

test("theo tuần: gửi week, tuần không có bài → «Chưa có bài thi» (AC3)", async ({ page }) => {
  const asked: string[] = [];
  await open(page, { overviewHandler: (r) => { asked.push(r.request().url()); return ok(r, { scope: "week", exams: [], submissions: 0, pass_rate: null, mean: null, median: null, distribution: null }); } });
  await page.getByRole("radio", { name: "Theo tuần" }).click();
  await page.locator("main").getByLabel("Tuần", { exact: true }).fill("2026-W20");
  await expect(page.getByText("Chưa có bài thi", { exact: true })).toBeVisible();
  expect(asked.some((u) => u.includes("week=2026-W20"))).toBe(true);
});

test("liên kết «Xem ở Báo cáo lỗ hổng» chỉ khi chủ đề trùng báo cáo; lớp chưa có báo cáo → không liên kết (AC4)", async ({ page }) => {
  await open(page);
  const t = hardView(page);
  await expect(t.getByRole("link", { name: "Xem ở Báo cáo lỗ hổng" })).toHaveCount(1);
});

test("lớp chưa có báo cáo: không liên kết (AC4)", async ({ page }) => {
  await open(page, { latest: null });
  await expect(hardView(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem ở Báo cáo lỗ hổng" })).toHaveCount(0);
});

test("so sánh lớp: chỉ khi ≥ 2 lớp; lớp dưới 5 bài nộp «Chưa đủ» (AC6)", async ({ page }) => {
  await open(page, { compare: [
    { course_id: "c1", class_code: "761987", name: "An ninh mạng", exams: 2, submissions: 10, enough: true, mean: "6.50", median: "6.00", pass_rate: "0.70" },
    { course_id: "c2", class_code: "761988", name: "Mạng máy tính", exams: 1, submissions: 4, enough: false, mean: null, median: null, pass_rate: null },
  ] });
  const t = page.getByRole("table", { name: /So sánh điểm thi/ });
  await expect(t.getByText("6,5")).toBeVisible();
  await expect(t.getByText("Chưa đủ")).toHaveCount(3);
});

test("một lớp: không có bảng so sánh (AC6)", async ({ page }) => {
  await open(page, { compare: [{ course_id: "c1", class_code: "761987", name: "An ninh mạng", exams: 2, submissions: 10, enough: true, mean: "6.50", median: "6.00", pass_rate: "0.70" }] });
  await expect(page.getByRole("heading", { name: "Điểm thi", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "So sánh các lớp" })).toHaveCount(0);
});

test("lớp chưa có bài thi công bố → EmptyState một dòng (AC8)", async ({ page }) => {
  await open(page, { trend: [] });
  await expect(page.getByText("Chưa có bài thi công bố")).toBeVisible();
});

test("overview lỗi → thông báo + Thử lại (AC8)", async ({ page }) => {
  await open(page, { overviewHandler: (r) => fail(r, 500, "INTERNAL") });
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(1); // bỏ vùng thông báo đường dẫn rỗng của Next
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
});

test("S10-23: khung biểu đồ riêng; tên dài không đè trục, trỏ/chạm đọc tên đủ", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 390 : 1440, height: 900 });
  const titles = Array.from({ length: 14 }, (_, i) => `Bài thi ${i + 1} — Thiết kế và bảo vệ các kết nối mạng trong hệ thống phân tán`);
  await open(page, { trend: titles.map((title, i) => ({ ...TREND[0], exam_id: `long-${i + 1}`, title })) });
  const hist = page.getByRole("figure", { name: "Phân bố điểm" });
  const trend = page.getByRole("img", { name: "Điểm trung bình theo bài thi", exact: true });
  await expect(hist).toBeVisible();
  await expect(trend.locator("[data-part=chart-point]")).toHaveCount(titles.length);
  await expect(trend.locator("[data-part=chart-axis-label]").last()).toHaveText("5,83");
  const histPanel = hist.locator("xpath=ancestor::*[@data-ep-panel][1]");
  const trendPanel = trend.locator("xpath=ancestor::*[@data-ep-panel][1]");
  await expect(histPanel.getByRole("figure", { name: "Phân bố điểm" })).toBeVisible();
  await expect(trendPanel.getByRole("figure", { name: "Phân bố điểm" })).toHaveCount(0);
  await expect(page.locator("main [data-ep-panel] [data-ep-panel]")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Theo bài" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Theo tuần" })).toBeVisible();
  expect(await hist.locator("[title] span[style]").first().evaluate(e => {
    const s = getComputedStyle(e);
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = s.getPropertyValue("--ep-ink-2").trim();
    const ink = c.fillStyle;
    c.fillStyle = s.backgroundColor;
    return c.fillStyle === ink;
  })).toBe(true);
  const labels = await trend.locator("[data-part=chart-x-label]").evaluateAll(nodes => nodes.map(e => {
    const { left, right } = e.getBoundingClientRect();
    return { left, right };
  }));
  expect(labels.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < labels.length; i++) expect(labels[i].left).toBeGreaterThanOrEqual(labels[i - 1].right);
  const point = trend.locator("[data-part=chart-point]").nth(5);
  if (mobile) await point.tap();
  else await point.hover();
  await expect(trend.locator("xpath=parent::figure").locator("figcaption")).toContainText(titles[5]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(mobile ? 390 : 1440);
});

test("S10-23: chạm lệch dưới hai điểm sát nhau ở 375 px vẫn đọc đúng bài", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.setViewportSize({ width: 375, height: 900 });
  const exams = Array.from({ length: 24 }, (_, i) => ({ ...TREND[0], exam_id: `near-${i}`, title: `Bài thi ${i + 1} — Mạng máy tính` }));
  await open(page, { trend: exams });
  const trend = page.getByRole("img", { name: "Điểm trung bình theo bài thi", exact: true });
  const points = trend.locator("[data-part=chart-point]");
  await expect(points).toHaveCount(exams.length);
  await trend.scrollIntoViewIfNeeded();
  for (const i of [5, 6, 5]) {
    const box = (await points.nth(i).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 16);
    await expect(trend.locator("..").locator("figcaption")).toContainText(exams[i].title);
  }
});

test("S10-23: nhãn đầu và cuối chữ rộng không đè nhãn kề", async ({ page }, info) => {
  const width = info.project.name === "mobile" ? 375 : 1440;
  await page.setViewportSize({ width, height: 900 });
  const titles = Array.from({ length: 5 }, (_, i) => `WWWWWWWWWWW — tên đầy đủ ${i + 1}`);
  await open(page, { trend: titles.map((title, i) => ({ ...TREND[0], exam_id: `wide-${i}`, title })) });
  const trend = page.getByRole("img", { name: "Điểm trung bình theo bài thi", exact: true });
  await expect(trend.locator("[data-part=chart-point]")).toHaveCount(titles.length);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const { box, labels } = await trend.evaluate(svg => {
    const { left, right } = svg.getBoundingClientRect();
    return { box: { left, right }, labels: Array.from(svg.querySelectorAll("[data-part=chart-x-label]"), node => {
      const { left, right } = node.getBoundingClientRect();
      return { left, right };
    }) };
  });
  expect(labels.length).toBeGreaterThanOrEqual(2);
  expect(labels[0].left).toBeGreaterThanOrEqual(box.left);
  expect(labels.at(-1)!.right).toBeLessThanOrEqual(box.right);
  for (let i = 1; i < labels.length; i++) expect(labels[i].left).toBeGreaterThanOrEqual(labels[i - 1].right);
  const points = trend.locator("[data-part=chart-point]");
  const caption = trend.locator("xpath=parent::figure").locator("figcaption");
  await points.first().focus();
  await expect(caption).toContainText(titles[0]);
  await points.last().focus();
  await expect(caption).toContainText(titles[4]);
});

test("S10-23: lọc câu sai bằng tỷ lệ gốc, giữ con trỏ qua trang toàn 0", async ({ page }, info) => {
  const asked: Array<[string | null, string | null]> = [];
  const mobile = info.project.name === "mobile";
  const tiny = { ...HARD[0], item_id: "tiny", title: "Sai rất ít", wrong_rate: "0.0001" };
  const zero = { ...HARD[1], item_id: "zero", title: "Mọi lượt đều đúng", wrong_rate: "0.0000" };
  await open(page, { hardHandler: (r) => {
    const q = new URL(r.request().url()).searchParams;
    const exam = q.get("exam_id");
    const cursor = q.get("cursor");
    asked.push([exam, cursor]);
    return ok(r, exam ? { items: [zero], next_cursor: null } : cursor
      ? { items: [tiny, HARD[0]], next_cursor: null }
      : { items: [zero], next_cursor: "hard-2" });
  } });
  const section = page.locator("[data-ep-section]").filter({ has: page.getByRole("heading", { name: "Câu sai nhiều nhất" }) });
  const empty = section.getByText("Chưa có câu nào cần chú ý", { exact: true });
  await expect(empty).toBeVisible();
  await expect(section.getByText(zero.title)).toHaveCount(0);
  await section.getByRole("button", { name: "Tải thêm" }).click();
  const view = page.getByRole(mobile ? "list" : "table", { name: "Câu sai nhiều nhất", exact: true });
  await expect(view.getByText(tiny.title, { exact: true })).toBeVisible();
  await expect(view.getByText(HARD[0].title, { exact: true })).toBeVisible();
  await expect(view.getByRole("link", { name: "Xem ở Báo cáo lỗ hổng" })).toHaveCount(2);
  await expect(section.getByText(zero.title)).toHaveCount(0);
  await expect(section.locator("[data-scroll-x]:visible")).toHaveCount(0);
  await page.getByLabel("Bài thi", { exact: true }).selectOption(E1);
  await expect(empty).toBeVisible();
  await expect(page.getByRole("figure", { name: "Phân bố điểm" })).toBeVisible();
  expect(asked).toEqual([[null, null], [null, "hard-2"], [E1, null]]);
});

test("S10-23: đổi lớp khi GET overview và câu sai của bài cũ đang chờ", async ({ page }) => {
  const b = { ...COURSE, id: "00000000-0000-7000-8000-00000000c002", class_code: "761988", name: "An ninh mạng nâng cao" };
  let release!: () => void;
  const hold = new Promise<void>((go) => { release = go; });
  const stale: string[] = [];
  const bFilters: Array<string | null> = [];
  const read = (kind: "overview" | "hard"): NonNullable<Mock["overviewHandler"]> => async r => {
    const u = new URL(r.request().url());
    const courseB = u.pathname.includes(b.id);
    if (courseB) bFilters.push(u.searchParams.get("exam_id"));
    if (!courseB && u.searchParams.get("exam_id") === E1) {
      stale.push(kind);
      await hold;
    }
    if (kind === "overview") return ok(r, overview(courseB ? E2 : E1)).catch(() => undefined);
    return ok(r, { items: [{ ...HARD[0], title: courseB ? "Câu sai của lớp B" : "Câu sai của lớp A", item_id: courseB ? "b" : "a" }], next_cursor: null }).catch(() => undefined);
  };
  await open(page, { courses: [COURSE, b], overviewHandler: read("overview"), hardHandler: read("hard") });
  await expect(hardView(page).getByText("Câu sai của lớp A", { exact: true })).toBeVisible();
  const filter = page.getByLabel("Bài thi", { exact: true });
  await filter.selectOption(E1);
  await expect.poll(() => stale.sort()).toEqual(["hard", "overview"]);
  await page.getByRole("button", { name: /^Chọn lớp, đang xem/ }).click();
  await page.getByRole("dialog", { name: "Chọn lớp" }).getByRole("menuitem", { name: /761988/ }).click();
  await expect(hardView(page).getByText("Câu sai của lớp B", { exact: true })).toBeVisible();
  await expect(page.getByText("Trung bình 7,5 · trung vị 7 · đạt 75% · 4 bài nộp")).toBeVisible();
  release();
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("radio", { name: "Theo bài" })).toBeChecked();
  await expect(hardView(page).getByText("Câu sai của lớp A", { exact: true })).toHaveCount(0);
  await expect(hardView(page).getByRole("link", { name: "Xem ở Báo cáo lỗ hổng" })).toHaveAttribute("href", "/insights");
  expect(bFilters).toEqual([null, null]);
});

test("375 px: biểu đồ co theo bề rộng, không tràn ngang (AC10)", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "chỉ bề rộng di động");
  await open(page);
  await expect(page.getByRole("figure", { name: "Phân bố điểm" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

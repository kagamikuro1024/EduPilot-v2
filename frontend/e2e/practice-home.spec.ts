import { expect, test, type Page } from "@playwright/test";
import { err, json, practiceApi, TOPICS } from "./support/practice-fixtures";
import { asDemo } from "./support/session";

const topics = (page: Page) => page.getByRole("list", { name: "Chủ đề luyện tập" });
const primary = (page: Page) => page.locator('main [data-variant="primary"]:visible');
const short = ["Một", "Hai", "Ba", "Bốn", "Năm"].map((name) => ({ topic: `Mục thiếu ${name}`, available: 4 }));
const enough = [5, 9, 24, 5, 9, 24, 5, 9].map((available, i) => ({ topic: `Chủ đề ${i + 1}`, available }));

test.beforeEach(async ({ context }) => { await asDemo(context, "student", { person: "sv-2" }); });

for (const [i, count] of [5, 9, 10].entries()) {
  test(`S06-1/2: mở ${count} câu với số có sẵn ${enough[i].available}; 5 mục thiếu ở cuối và không có đích`, async ({ page }) => {
    const offered = enough.flatMap((topic, j) => short[j] ? [short[j], topic] : [topic]);
    const api = await practiceApi(page, {
      "GET overview": (r) => r.fulfill(json({ recommended: null, topics: offered, in_progress: [] })),
    }, { topicCount: count });
    await page.goto("/practice");
    const list = topics(page);
    const rows = list.getByRole("listitem");
    await expect(rows).toHaveCount(13);
    for (const [index, { topic }] of [...enough, ...short].entries()) {
      const row = rows.nth(index);
      await expect(row.getByText(topic, { exact: true })).toBeVisible();
      if (index >= enough.length) {
        await expect(row.getByText("Chưa đủ câu", { exact: true })).toBeVisible();
        await expect(row.getByRole("button")).toHaveCount(0);
        await expect(row).not.toContainText("›");
      }
    }
    await expect(primary(page)).toHaveCount(0);
    const row = rows.nth(i);
    const { topic, available } = enough[i];
    await expect(row.getByText(`Có ${available} câu`, { exact: true })).toBeVisible();
    await expect(row.getByText(`Luyện ${count} câu`, { exact: true })).toBeVisible();
    await expect(row).toContainText("›");
    const activate = row.getByRole("button", { name: `Luyện ${topic}, ${count} câu`, exact: true });
    if (i === 0) await row.getByText(`Luyện ${count} câu`, { exact: true }).click({ force: true });
    else await activate.press("Enter");
    await expect(page.getByText(`Câu 1/${count}`, { exact: true })).toBeVisible();
    expect(api.calls.filter((c) => c.path === "/start").map((c) => JSON.parse(c.body))).toEqual([{ mode: "TOPIC", topic, count }]);
  });
}

test("S06-3/4/7: đích chính lần lượt là lượt dở, khuyến nghị hoặc Bắt đầu; còn lượt dở khi không có chủ đề", async ({ page }) => {
  const open = [
    { id: "one", mode: "TOPIC", topic: "Hàm băm", item_count: 9, current_index: 2, deadline_at: null },
    { id: "two", mode: "MOCK", topic: null, item_count: 20, current_index: 5, deadline_at: null },
  ];
  const recommended = { topic: "Mật mã khối", count: 8 };
  let overview = { recommended, topics: TOPICS, in_progress: open };
  await practiceApi(page, { "GET overview": (r) => r.fulfill(json(overview)) });
  await page.goto("/practice?topic=Hàm+băm");
  await expect(primary(page)).toHaveCount(1);
  await expect(primary(page)).toHaveText("Tiếp tục");
  const resume = page.getByRole("list", { name: "Lượt đang dở" });
  await expect(resume.getByRole("link", { name: "Thi thử", exact: true })).toHaveAttribute("href", /\/practice\/two\?/);
  const rec = page.getByRole("list", { name: "Khuyến nghị luyện tập" });
  await expect(rec.getByRole("button", { name: "Luyện Hàm băm, 6 câu", exact: true })).toBeVisible();
  await expect(rec).not.toContainText("phản hồi ngay sau mỗi câu");
  await page.getByRole("tab", { name: "Thi thử", exact: true }).click();
  await expect(primary(page)).toHaveCount(1);
  await expect(primary(page)).toHaveText("Bắt đầu");
  await expect(resume.getByRole("link", { name: "Hàm băm", exact: true })).toHaveAttribute("href", /\/practice\/one\?/);
  await expect(rec.getByRole("button", { name: "Luyện Hàm băm, 6 câu", exact: true })).toBeEnabled();

  overview = { ...overview, in_progress: [], topics: TOPICS };
  await page.goto("/practice?topic=Ít+câu");
  await expect(primary(page)).toHaveCount(1);
  await expect(primary(page)).toHaveAccessibleName("Luyện Mật mã khối, 8 câu");

  overview = { ...overview, in_progress: open, topics: [] };
  await page.reload();
  await expect(primary(page)).toHaveCount(1);
  await expect(primary(page)).toHaveText("Tiếp tục");
  await expect(rec).toHaveCount(0);
  await expect(page.getByText("Giảng viên chưa mở câu hỏi", { exact: true })).toBeVisible();
});

test("S06-5: giữ POST, khóa cả chuột lẫn phím kể cả Thi thử, thử lại trong đúng hàng và dùng cùng khóa", async ({ page }) => {
  const release = Promise.withResolvers<void>();
  let tries = 0;
  const api = await practiceApi(page, { "POST start": async (r, next) => {
    if (++tries !== 1) return next();
    await release.promise;
    return r.fulfill(err(400, "BAD_REQUEST"));
  } }, { topicCount: 6 });
  const list = topics(page);
  const active = list.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Luyện Hàm băm, 6 câu", exact: true }) });
  const other = list.getByRole("button", { name: "Luyện Mật mã khối, 8 câu", exact: true });
  try {
    await page.goto("/practice");
    const btn = active.getByRole("button", { name: "Luyện Hàm băm, 6 câu", exact: true });
    await btn.dblclick();
    await expect(active.getByText("Đang mở…", { exact: true })).toBeVisible();
    await expect(btn).toHaveAttribute("aria-busy", "true");
    await expect(btn).toBeDisabled();
    await expect(other).toBeDisabled();
    await other.click({ force: true });
    await other.press("Enter");
    await other.press("Space");
    await page.getByRole("tab", { name: "Thi thử", exact: true }).click();
    await expect(page.getByRole("button", { name: "Bắt đầu", exact: true })).toBeDisabled();
    await page.getByLabel("Số câu").press("Enter");
    expect(api.calls.filter((c) => c.path === "/start")).toHaveLength(1);
    await page.getByRole("tab", { name: /Theo chủ đề/ }).click();
  } finally {
    release.resolve();
  }
  const retry = active.getByRole("button", { name: "Thử lại", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByRole("button", { name: "Thử lại", exact: true })).toHaveCount(1);
  await retry.click();
  await expect(page.getByText("Câu 1/6", { exact: true })).toBeVisible();
  const posts = api.calls.filter((c) => c.path === "/start");
  expect(posts).toHaveLength(2);
  expect(posts[0].headers["idempotency-key"]).toBeTruthy();
  expect(posts[1].headers["idempotency-key"]).toBe(posts[0].headers["idempotency-key"]);
  expect(posts[1].body).toBe(posts[0].body);
});

test("S06-6: lượt gần đây hiển thị kết quả theo ba cột và cả hàng mở lượt", async ({ page }, info) => {
  const entry = { mode: "TOPIC", started_at: "2026-10-07T02:30:00Z", submitted_at: null, item_count: 10 };
  await practiceApi(page, { "GET history": (r) => r.fulfill(json({ next_cursor: null, items: [
    { ...entry, id: "done", topic: "Hàm băm", status: "SUBMITTED", correct: 7 },
    { ...entry, id: "doing", topic: "Mật mã khối", status: "IN_PROGRESS", correct: null },
  ] })) });
  await page.goto("/practice");
  const desktop = info.project.name === "desktop";
  const history = page.getByRole(desktop ? "table" : "list", { name: "Lượt gần đây", exact: true });
  if (desktop) {
    await expect(history.getByRole("columnheader")).toHaveText(["Chủ đề", "Kết quả", "Ngày"]);
  }
  const recent = history.getByText("Đúng 7/10", { exact: true });
  await expect(recent).toBeVisible();
  await expect(history.getByText("Đang làm", { exact: true })).toBeVisible();
  // Chạm vào ô kết quả, không phải tiêu đề: link được kéo phủ cả hàng trên mobile.
  await recent.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const { x, y, width, height } = (await recent.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(page).toHaveURL(/\/practice\/done\?course=/);
});

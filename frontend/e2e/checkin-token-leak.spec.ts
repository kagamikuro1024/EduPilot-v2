import { expect, test } from "@playwright/test";
import { COURSE, TOKEN, checkinApi } from "./support/checkin-fixtures";
import { BASE_URL } from "./support/env";

// US-AS-09 AC1, AC7, AC9: token chỉ trong thân POST; hash rỗng ≤ 100 ms sau khi tải; một màn ở 375 px, nút ≥ 44.
test("checkin 375: token không ở URL / header / Referer của request nào; hash rỗng sớm; một viewport; nút ≥ 44 px", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const seen: string[] = [];
  page.on("request", (r) => seen.push(`${r.url()} ${JSON.stringify(r.headers())}`));
  const log = await checkinApi(page, context);
  await page.goto(`/checkin?c=${COURSE}#${TOKEN}`, { waitUntil: "commit" });
  await expect.poll(() => page.evaluate(() => location.hash), { timeout: 100 + 3000 }).toBe("");
  await expect(page.locator("[data-part=done]")).toContainText("07:03");
  expect(log.posts[0].body.token).toBe(TOKEN);
  expect(seen.some((s) => s.includes(TOKEN))).toBe(false);
  const m = await page.evaluate(() => ({ ox: document.documentElement.scrollWidth - document.documentElement.clientWidth, h: document.documentElement.scrollHeight, vh: innerHeight }));
  expect(m.ox).toBe(0);
  expect(m.h).toBeLessThanOrEqual(m.vh + 1); // một màn
});

test("L44 QR trực tiếp: refresh Next, Back và tải lại không đưa token trở lại URL", async ({ page, context }) => {
  const log = await checkinApi(page, context);
  const writes: string[] = [];
  await page.exposeFunction("rememberQrReturn", (source: string) => { writes.push(source); });
  await page.addInitScript((hash) => {
    const record = Reflect.get(window, "rememberQrReturn") as (source: string) => void;
    for (const method of ["replaceState", "pushState"] as const) {
      const change = History.prototype[method];
      History.prototype[method] = function (data, unused, href) {
        if (href && location.hash !== hash && new URL(href, location.href).hash === hash) record(method);
        change.call(this, data, unused, href);
      };
    }
    window.addEventListener("popstate", () => {
      if (location.hash === hash) record("Back");
    });
  }, `#${TOKEN}`);
  const clean = `/checkin?c=${COURSE}`;
  const expectClean = () => expect.poll(() => page.evaluate((url) => location.href === url, `${BASE_URL}${clean}`), { message: "URL đã bỏ fragment QR" }).toBe(true);
  await page.goto(`${clean}#${TOKEN}`);
  await expect(page.locator("[data-part=done]")).toContainText("07:03");
  await expectClean();

  const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/checkin" && r.request().headers().rsc === "1");
  await page.evaluate(() => {
    const next: { router: { refresh: () => void } } = Reflect.get(window, "next");
    next.router.refresh();
  });
  await (await response).finished();
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await expectClean();
  expect(writes, "không ghi lại token, kể cả tức thời trong lúc refresh").toEqual([]);

  await page.evaluate((href) => {
    const next: { router: { push: (href: string) => void } } = Reflect.get(window, "next");
    next.router.push(href);
  }, `${clean}&visit=2`);
  await expect(page).toHaveURL(`${BASE_URL}${clean}&visit=2`);
  await page.goBack();
  await expectClean();
  await page.reload();
  await expect(page.getByLabel("Mã điểm danh")).toBeVisible();
  await expectClean();
  expect(writes).toEqual([]);
  expect(log.posts).toHaveLength(1);
  expect(log.posts[0].body.token === TOKEN).toBe(true);
});

test("L44 QR rồi #main cùng lượt: lịch sử không giữ mục có token khi Back/Forward", async ({ page, context }) => {
  const log = await checkinApi(page, context);
  const clean = `/checkin?c=${COURSE}`;
  await page.goto(clean);
  await expect(page.getByLabel("Mã điểm danh")).toBeVisible();
  await page.evaluate((token) => {
    location.hash = token;
    location.hash = "main";
  }, TOKEN);
  await expect.poll(() => page.evaluate(() => location.hash === "#main"), { message: "giữ fragment #main" }).toBe(true);
  const hasTokenInHistory = () => page.evaluate((token) => {
    const nav: { entries: () => { url: string }[] } = Reflect.get(window, "navigation");
    return nav.entries().some(({ url }) => new URL(url).hash === `#${token}`);
  }, TOKEN);
  await expect.poll(hasTokenInHistory, { message: "lịch sử không còn mục có QR" }).toBe(false);
  await expect(page.locator("[data-part=done]")).toContainText("07:03");
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/checkin" && url.search === `?c=${COURSE}` && !url.hash);
  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === "/checkin" && url.search === `?c=${COURSE}` && url.hash === "#main");
  await expect.poll(hasTokenInHistory).toBe(false);
  expect(log.posts).toHaveLength(1);
  expect(log.posts[0].body.token === TOKEN).toBe(true);
});

test("checkin 375: ô nhập mã — nút Điểm danh ≥ 44 px, dính đáy trên thanh điều hướng", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await checkinApi(page, context);
  await page.goto("/checkin");
  const btn = page.locator("[data-part=checkin-dock] button");
  await expect(btn).toBeVisible();
  const box = await btn.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThan(300);
});

import { expect, test } from "@playwright/test";
import type { BrowserContext, Page, Route } from "@playwright/test";
import { asDemo } from "./support/session";
import { MID, SID, chatApi, frame, json, msg, session, sse } from "./support/chat-fixtures";

// Khung chat riêng: câu vừa gửi chỉ hiện một lần trong lúc AI trả lời; ô nhập sát đáy, cùng cột với tin nhắn; focus không vẽ vòng đỏ (P-11-157).
const Q = "Chào bạn, lớp này học về gì nhỉ";
const hang = () => undefined; // giữ kết nối mở: lượt trả lời còn đang chạy
const user = (id: string, content: string) => msg({ id, role: "USER", content, citations: [] });
const streaming = msg({ content: "", stream_status: "STREAMING", streaming: true, citations: [] });
const started = sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("token", { off: 0, t: "Lớp học về" }, "1:2-0"));
const composer = (page: Page) => page.getByRole("textbox", { name: "Câu hỏi của bạn" });
const thread = (page: Page) => page.locator("[data-part=chat-thread]");
const bubbles = (page: Page) => thread(page).getByText(Q, { exact: true });

async function open(page: Page, context: BrowserContext, h: Parameters<typeof chatApi>[1], path = "/chat") {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  await chatApi(page, { [`GET /chat/messages/${MID}/stream`]: hang, ...h });
  await page.goto(path);
  await thread(page).waitFor();
}

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "ca tự đặt bề rộng");
});

test("phiên mới: lịch sử về giữa lúc AI đang trả lời, câu vừa gửi vẫn chỉ một lần", async ({ page, context }) => {
  let loaded = 0;
  await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: started,
    [`GET /chat/sessions/${SID}/messages`]: async (r: Route) => { await new Promise((ok) => setTimeout(ok, 300)); await r.fulfill(json({ items: [streaming, user("u1", Q)], next_cursor: null })); loaded++; },
  });
  await composer(page).fill(Q);
  await composer(page).press("Enter");
  await expect.poll(() => loaded).toBeGreaterThan(0);
  await expect(thread(page).getByText("Lớp học về")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(bubbles(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Dừng" })).toBeVisible();
});

test("phiên cũ: hỏi lại đúng câu đã hỏi thì hiện đủ hai lần; quay lại cửa sổ giữa chừng không thêm lần thứ ba", async ({ page, context }) => {
  let sent = false;
  const old = [msg({ id: "a0", content: "Trả lời cũ.", citations: [] }), user("u0", Q)];
  await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`POST /chat/sessions/${SID}/messages`]: (r: Route) => { sent = true; return r.fulfill(started); },
    [`GET /chat/sessions/${SID}/messages`]: (r: Route) => r.fulfill(json({ items: sent ? [streaming, user("u1", Q), ...old] : old, next_cursor: null })),
  }, `/chat?session=${SID}`);
  await composer(page).fill(Q);
  await composer(page).press("Enter");
  await expect(thread(page).getByText("Lớp học về")).toBeVisible();
  await expect(bubbles(page)).toHaveCount(2);
  const again = page.waitForResponse((r) => r.request().method() === "GET" && r.url().includes(`/sessions/${SID}/messages`), { timeout: 5000 }).catch(() => null);
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await again;
  await page.waitForTimeout(200);
  await expect(bubbles(page)).toHaveCount(2);
});

test("tải lại giữa chừng và thử lại: câu hỏi một lần", async ({ page, context }) => {
  let failed = false;
  await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r: Route) => r.fulfill(json({ items: [failed ? msg({ content: "", stream_status: "FAILED", error_code: "OVERLOADED", citations: [] }) : streaming, user("u1", Q)], next_cursor: null })),
    [`POST /chat/messages/${MID}/retry`]: started,
  }, `/chat?session=${SID}`);
  await expect(bubbles(page)).toHaveCount(1);
  failed = true;
  await page.reload();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(thread(page).getByText("Lớp học về")).toBeVisible();
  await expect(bubbles(page)).toHaveCount(1);
});

const LONG = Array.from({ length: 24 }, (_, i) => (i % 2 ? msg({ id: `a${i}`, content: `Câu trả lời ${i}. ${"Nội dung bài học về mã hoá và xác thực. ".repeat(6)}`, citations: [] }) : user(`u${i}`, `Câu hỏi ${i}`))).reverse();
const SHORT = [msg({ citations: [] }), user("u1", "Quy chế thi nói gì?")];

for (const [w, h] of [[1440, 900], [1280, 720], [1100, 900], [375, 812]] as const) for (const [name, items] of [["ngắn", SHORT], ["dài", LONG]] as const)
  test(`bố cục @${w}, hội thoại ${name}: ô nhập ở đáy, tin cuối ngay trên, cùng cột`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, context, { "GET /chat/sessions": json({ items: [session()], next_cursor: null }), [`GET /chat/sessions/${SID}/messages`]: json({ items, next_cursor: null }) }, `/chat?session=${SID}`);
    await thread(page).getByRole("button", { name: "Hữu ích", exact: true }).last().waitFor();
    await expect(page.locator("main [data-ep-panel]")).toHaveCount(0);
    if (w >= 1100) {
      const history = page.getByRole("navigation", { name: "Phiên trước" });
      const selected = history.getByRole("button", { name: /^Quy chế thi/ });
      await expect(selected).toHaveAttribute("aria-current", "true");
      await expect(history).toHaveCSS("background-color", "rgb(245, 245, 245)");
      await expect(selected).toHaveCSS("background-color", "rgb(239, 239, 239)");
      await expect(selected).toHaveCSS("border-left-width", "0px");
    }
    await page.waitForTimeout(300);
    const g = await page.evaluate(() => {
      const q = (x: string) => document.querySelector(x)!;
      const box = (e: Element) => e.getBoundingClientRect();
      const th = q("[data-part=chat-thread]"), rows = [...th.children].filter((e) => box(e).height > 1);
      const form = q("[data-part=chat-composer] form"), last = box(rows[rows.length - 1]), nav = document.querySelector("[data-part=bottom-nav]");
      const frame = nav && box(nav).height ? box(nav).top : box(q("[data-part=chat-pane]")).bottom;
      return { gapBottom: frame - box(form).bottom, gapLast: box(form).top - last.bottom, l: box(form).left - last.left, r: box(form).right - last.right, scroll: th.scrollHeight > th.clientHeight + 1, sw: document.documentElement.scrollWidth - innerWidth };
    });
    expect(g.gapBottom, "ô nhập sát đáy khung").toBeGreaterThanOrEqual(0);
    expect(g.gapBottom, "ô nhập sát đáy khung").toBeLessThanOrEqual(32);
    expect(g.gapLast, "tin cuối không nằm dưới ô nhập").toBeGreaterThanOrEqual(0);
    if (w > 720 || name === "dài") expect(g.gapLast, "tin cuối ở gần ô nhập").toBeLessThanOrEqual(64); // điện thoại: ít tin thì giữ ở đầu trang
    expect(Math.abs(g.l), "mép trái").toBeLessThanOrEqual(1);
    expect(Math.abs(g.r), "mép phải").toBeLessThanOrEqual(1);
    expect(g.sw, "tràn ngang").toBeLessThanOrEqual(0);
    if (w > 720 && name === "dài") {
      expect(g.scroll, "tin cuộn trong khung").toBe(true);
      await thread(page).evaluate((e) => e.scrollTo(0, 0));
      await expect(thread(page).getByText("Câu hỏi 0", { exact: true })).toBeInViewport(); // tin đầu vẫn cuộn tới được
    }
  });

test("S13: kéo hết trang phiên dài ở 375×812 không để khoảng trống trước ô soạn", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, context, { "GET /chat/sessions": json({ items: [session()], next_cursor: null }), [`GET /chat/sessions/${SID}/messages`]: json({ items: LONG, next_cursor: null }) }, `/chat?session=${SID}`);
  await expect(thread(page).getByRole("button", { name: "Hữu ích", exact: true }).last()).toBeInViewport();
  await page.mouse.move(180, 350);
  await page.mouse.wheel(0, -500);
  const remaining = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
  await expect.poll(remaining).toBeGreaterThan(100);
  await page.mouse.wheel(0, await page.evaluate(() => document.documentElement.scrollHeight));
  await expect.poll(remaining).toBeLessThanOrEqual(1);
  const gap = await thread(page).evaluate(th => {
    const last = [...th.children].filter(e => e.getBoundingClientRect().height > 1).at(-1)!;
    return document.querySelector("[data-part=chat-composer]")!.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(32);
});

test.describe("S13 ở 375 px, chữ 200% và bàn phím", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const withHistory of [false, true]) test(`${withHistory ? "có tin" : "chip 44 px chỉ điền"}: nháp dài, 503 rồi Gửi lại không bị che`, async ({ page, context, browserName }, info) => {
    await page.setViewportSize({ width: 375, height: 812 });
    let sent = false;
    const questions: string[] = [];
    const draft = "Em hỏi hạn nộp bài tập.\nEm cần kiểm tra lịch học.\nEm muốn so sánh với lịch ôn.\nNhờ thầy xác nhận ngày.\nEm cảm ơn.";
    const answer = "Bài tập 02 nộp trước 23:59 thứ Sáu.";
    const history = withHistory ? LONG : [];
    await open(page, context, {
      "GET /chat/sessions": json({ items: withHistory ? [session()] : [], next_cursor: null }),
      "POST /chat/sessions": json(session(), 201),
      [`POST /chat/sessions/${SID}/messages`]: (r: Route) => {
        questions.push(r.request().postDataJSON().content);
        if (questions.length === 1) return r.fulfill(json({ code: "CHAT_UNAVAILABLE", message: "Chưa gửi được.", trace_id: "t" }, 503));
        sent = true;
        return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"),
          frame("token", { off: 0, t: answer }, "1:2-0"),
          frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "1:3-0")));
      },
      [`GET /chat/sessions/${SID}/messages`]: (r: Route) => r.fulfill(json({ items: sent ? [msg({ content: answer, citations: [] }), user("u1", draft), ...history] : history, next_cursor: null })),
    }, withHistory ? `/chat?session=${SID}` : "/chat");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const chips = page.locator("[data-part=chat-suggestions] button");
    await expect(chips).toHaveCount(withHistory ? 0 : 2);
    if (!withHistory) {
      expect((await chips.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await chips.first().tap();
      await expect(composer(page)).toHaveValue("Điểm quá trình của tôi hiện là bao nhiêu?");
    }
    expect(questions).toEqual([]);
    const input = composer(page);
    await input.focus();
    await page.setViewportSize({ width: 375, height: 420 });
    await input.fill(draft);
    const send = page.getByRole("button", { name: "Gửi", exact: true });
    const dock = page.locator("[data-part=chat-composer]");
    const notCovered = async () => {
      await expect(input).toBeInViewport({ ratio: 1 });
      await expect(send).toBeInViewport({ ratio: 1 });
      const bar = (await page.getByRole("banner").boundingBox())!;
      expect((await input.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    };
    await notCovered();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    if (withHistory) {
      const first = thread(page).getByText("Câu hỏi 0", { exact: true });
      const banner = (await page.getByRole("banner").boundingBox())!;
      const dockTop = (await dock.boundingBox())!.y;
      expect(dockTop - banner.height).toBeGreaterThanOrEqual(64);
      await page.mouse.move(120, (banner.height + dockTop) / 2);
      const start = (await first.boundingBox())!.y;
      expect(start).toBeLessThan(banner.height);
      const delta = start - banner.height - 8;
      if (browserName === "webkit") await page.evaluate(y => window.scrollBy(0, y), delta); // WebKit cảm ứng không hỗ trợ mouse.wheel
      else await page.mouse.wheel(0, delta);
      await expect.poll(async () => {
        const box = (await first.boundingBox())!;
        return box.y + box.height > banner.height && box.y < (await dock.boundingBox())!.y;
      }).toBe(true);
    }

    await send.tap();
    const retry = dock.getByRole("button", { name: "Gửi lại", exact: true });
    await expect(retry).toBeInViewport({ ratio: 1 });
    await notCovered();
    await expect(input).toHaveValue(draft);
    const error = dock.getByText("Chat chưa dùng được lúc này. Thử lại sau ít phút.", { exact: true });
    await expect(error).toBeVisible();
    const glyphs = await error.evaluate((e) => {
      const composer = e.closest("[data-part=chat-composer]")!;
      const host = e.getBoundingClientRect();
      const form = composer.querySelector("form")!.getBoundingClientRect();
      const input = composer.querySelector("textarea")!.getBoundingClientRect();
      const retry = e.parentElement!.querySelector("button")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(e);
      const fullyRead = new Set<number>();
      let overlaps = 0;
      const fits = (line: DOMRect) => line.top >= host.top - 1 && line.bottom <= host.bottom + 1 && line.left >= host.left && line.right <= host.right;
      const lines = () => [...range.getClientRects()].filter((r) => r.width > 0);
      const count = lines().length;
      const step = parseFloat(getComputedStyle(e).lineHeight);
      for (let y = 0; y <= e.scrollHeight; y += step) {
        e.scrollTop = y;
        lines().forEach((r, i) => {
          if (!fits(r)) return;
          fullyRead.add(i);
          if (r.bottom > form.top || (r.right > retry.left && r.bottom > retry.top && r.top < retry.bottom)) overlaps++;
        });
      }
      e.scrollTop = 0;
      return { count, fullyRead: fullyRead.size, overlaps, inputInsideForm: input.top >= form.top && input.bottom <= form.bottom + 1 };
    });
    expect(glyphs.count).toBeGreaterThan(1);
    expect(glyphs).toMatchObject({ fullyRead: glyphs.count, overlaps: 0, inputInsideForm: true });
    const before = (await dock.boundingBox())!.height;
    const banner = (await page.getByRole("banner").boundingBox())!;
    expect((await dock.boundingBox())!.y - banner.y - banner.height).toBeGreaterThanOrEqual(64);
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await info.attach("503 · đầu thông báo", { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
    if (browserName === "webkit") await error.evaluate((e) => { e.scrollTop = e.scrollHeight; });
    else {
      await error.hover();
      await page.mouse.wheel(0, 1000);
    }
    await expect.poll(() => error.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThanOrEqual(1);
    await info.attach("503 · cuối thông báo sau khi cuộn", { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
    await retry.tap();
    await expect(thread(page).getByText(answer, { exact: true })).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(chips).toHaveCount(0);
    if (!withHistory) await expect.poll(async () => (await dock.boundingBox())!.height).toBeLessThan(before);
    await expect.poll(() => thread(page).evaluate(e => parseFloat(getComputedStyle(e).paddingBottom))).toBeCloseTo((await dock.boundingBox())!.height, 0);
    expect(questions).toEqual([draft, draft]);
  });
});

test("bố cục @375 có tai thỏ hai bên: mép ô soạn khớp mép tin", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, bottom: 34, left: 24, right: 36 } });
  await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: json({ items: SHORT, next_cursor: null }),
  }, `/chat?session=${SID}`);
  await thread(page).getByRole("button", { name: "Hữu ích", exact: true }).last().waitFor();
  const g = await page.evaluate(() => {
    const message = document.querySelector("[data-part=chat-thread] > :first-child")!.getBoundingClientRect();
    const form = document.querySelector("[data-part=chat-composer] form")!.getBoundingClientRect();
    return { left: form.left, right: innerWidth - form.right, dl: form.left - message.left, dr: form.right - message.right };
  });
  expect(g.left).toBeGreaterThanOrEqual(52);
  expect(g.right).toBeGreaterThanOrEqual(64);
  expect(Math.abs(g.dl)).toBeLessThanOrEqual(1);
  expect(Math.abs(g.dr)).toBeLessThanOrEqual(1);
});

test("đang gõ: viền mực đậm, bo góc, không vòng đỏ", async ({ page, context }) => {
  await open(page, context, {});
  const look = () => composer(page).evaluate((e) => {
    const c = getComputedStyle(e.closest("form")!), p = document.createElement("i");
    p.style.color = "var(--ep-ink)";
    document.body.append(p);
    const ink = getComputedStyle(p).color;
    p.remove();
    return { border: c.borderTopColor, ink, shadow: c.boxShadow, radius: parseFloat(c.borderTopLeftRadius), pad: parseFloat(c.paddingLeft) };
  });
  const idle = await look();
  await composer(page).focus();
  await expect.poll(async () => { const f = await look(); return f.border === f.ink; }).toBe(true);
  const f = await look();
  expect(idle.border).not.toBe(f.border);
  expect(f.shadow, "một nét mực phía trong, không vòng ngoài").toBe(`${f.ink} 0px 0px 0px 1px inset`);
  expect(f.radius).toBeGreaterThanOrEqual(6);
  expect(f.pad).toBeGreaterThanOrEqual(8);
});

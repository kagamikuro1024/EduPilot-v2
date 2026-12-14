import { COURSE, TID, aiPost, json, row as threadRow, threadApi, view as threadView } from "./support/thread-fixtures";
import { expect, test, type Page } from "@playwright/test";
import { loadAudit, runAudit } from "./support/audit";
import { BASE_URL } from "./support/env";
import { rgbOf } from "./support/colors";
import { mockMe } from "./support/meMock";
import { practiceApi } from "./support/practice-fixtures";
import { panelViolations as violations } from "./support/panels";
import { settleGoto } from "./support/hydrate";
import { ROLES, routesFor } from "./support/routes";
import { asDemo, type DemoRole } from "./support/session";
import { redAreaPct } from "./support/redArea";
import { openScreen, SCREENS } from "./support/screens";
import { mockAdminApi, mockLlmApi, mockStaffApi, STAFF_DRAFT, STAFF_EXAM } from "./support/staffMock";
import { mockTake, TAKE_COURSE, TAKE_EXAM, type TakeKind } from "./support/takeMock";
import { SUB_B, gradingApi } from "./support/assignment-fixtures";

// "Panel có kỷ luật" (D59, FEAT-ui-panels). Chạy trên bản build có /dev/*: `pnpm build:gate` rồi `playwright test panels.spec.ts`.
// US-UI-02 AC1–AC5, AC7, AC8: token, hợp đồng DOM, NEST = 0, STRONG ≤ 3, WALL = 0, primitive trong panel, "chỉ qua token".
test.beforeEach(({ page }) => settleGoto(page));

/** Màu đã giải của một biểu thức CSS (var(...), oklch(...)) ở trang hiện tại, dạng chuỗi `rgb()` của computed style. */
async function resolved(page: Page, prop: "color" | "boxShadow" | "borderTopLeftRadius", expr: string) {
  return page.evaluate(([p, e]) => { const s = document.createElement("span"); document.body.appendChild(s); (s.style as unknown as Record<string, string>)[p] = e; const v = getComputedStyle(s)[p as "color"]; s.remove(); return v; }, [prop, expr] as const);
}

const cell = (page: Page, name: string) => page.locator(`[data-cell="${name}"]`);

test.describe("tokens", () => {
  test("bảng màu trung tính; panel không còn token bóng và bo góc riêng", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo token một lần");
    await page.goto("/dev/ui");
    const old = ["--ep-paper", "--ep-radius-panel", "--ep-elevation-1", "--ep-shadow-composer"];
    expect(await page.evaluate((names) => {
      const c = getComputedStyle(document.documentElement);
      return names.map((name) => c.getPropertyValue(name).trim());
    }, old)).toEqual(old.map(() => ""));
    const get = (n: string) => rgbOf(page, `var(${n})`);
    for (const [token, hex] of Object.entries({
      "--ep-canvas": "#FFFFFF",
      "--ep-surface-subtle": "#F5F5F5",
      "--ep-surface-strong": "#EFEFEF",
      "--ep-ink-2": "#4D4D4D",
      "--ep-ink-3": "#666666",
      "--ep-rule": "#DEDEDE",
    })) expect(await get(token), token).toBe(await rgbOf(page, hex));
    expect(await get("--ep-panel-border")).toBe(await get("--ep-rule"));
    const htmlBg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(await rgbOf(page, htmlBg)).toBe(await get("--ep-canvas")); // nền trang
  });
});

test.describe("dom contract", () => {
  test("Panel, PanelSection, ô nhấn: nền, viền, bán kính, bóng, padding, h3 (đọc computed ở /dev/ui#panel)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await page.goto("/dev/ui");
    const surface = await resolved(page, "color", "var(--ep-surface)");
    const rule = await resolved(page, "color", "var(--ep-rule)");
    const strong = await resolved(page, "color", "var(--ep-surface-strong)");
    const css = (loc: ReturnType<typeof cell>) => loc.locator("[data-ep-panel]").first().evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, bw: c.borderTopWidth, bc: c.borderTopColor, r: c.borderTopLeftRadius, sh: c.boxShadow, pad: c.paddingTop, tag: el.tagName }; });
    const md = await css(cell(page, "md · chỉ nội dung"));
    expect(md).toMatchObject({ bg: surface, bw: "1px", bc: rule, r: "12px", sh: "none", pad: "24px" });
    // P-107-5: Panel chỉ còn MỘT đệm (24 px); `lg` / `none` không còn — sát mép chỉ qua Split (list-detail)
    const secs = cell(page, "md · hai PanelSection").locator("[data-ep-panel-section]");
    const second = await secs.nth(1).evaluate((el) => { const c = getComputedStyle(el); return { bt: c.borderTopWidth, btc: c.borderTopColor, r: c.borderTopLeftRadius, sh: c.boxShadow, bl: c.borderLeftWidth, pt: c.paddingTop }; });
    expect(second).toMatchObject({ bt: "1px", btc: rule, r: "0px", sh: "none", bl: "0px", pt: "24px" });
    expect(await secs.first().evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
    expect(await secs.first().locator("h3").count()).toBe(1);
    const st = await cell(page, "1 ô nhấn").locator('[data-tone="strong"]').first().evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, r: c.borderTopLeftRadius, bw: c.borderTopWidth, sh: c.boxShadow }; });
    expect(st).toMatchObject({ bg: strong, r: "8px", bw: "0px", sh: "none" });
    // as="section"
    expect(await page.locator("[data-ep-panel]").count()).toBeGreaterThanOrEqual(14);
  });
});

test.describe("nest", () => {
  test("/dev/ui: NEST = 0, TITLE = 0, kể cả khi mở Dialog / Drawer / Popover", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    test.setTimeout(120_000);
    await page.goto("/dev/ui");
    expect(await violations(page)).toMatchObject({ nest: 0, title: 0, strongOver: 0, strongNested: 0, wall: 0 });
    const openers = page.locator("[data-open-overlay]");
    const n = await openers.count();
    for (let i = 0; i < n; i++) {
      await openers.nth(i).click({ timeout: 2_000 }).catch(() => undefined);
      expect(await violations(page), `sau khi mở lớp nổi #${i}`).toMatchObject({ nest: 0, title: 0 });
      await page.keyboard.press("Escape");
    }
  });
  for (const role of ROLES) {
    test(`route × vai ${role}: NEST = 0, TITLE = 0 (trạng thái có dữ liệu)`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "đo một lần");
      test.setTimeout(120_000);
      await asDemo(context, role as DemoRole);
      const bad: string[] = [];
      for (const route of routesFor(role)) {
        await page.goto(route);
        await page.locator("main, body").first().waitFor();
        const v = await violations(page);
        if (v.nest || v.title || v.strongOver || v.wall) bad.push(`${role} ${route}: ${JSON.stringify(v)}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

test.describe("strong cap / kpi wall", () => {
  test("ca gieo vi phạm bị bắt: 4 ô nhấn trong một panel; 3 Panel bằng nhau cùng hàng ở đầu trang", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await page.goto("/dev/ui?fixture=strong4");
    await page.locator('[data-part="strong4-fixture"] [data-ep-panel]').waitFor();
    expect((await violations(page)).strongOver, "STRONG ≤ 3 phải bắt được 4 ô").toBe(1);
    await page.goto("/dev/ui?fixture=wall");
    await page.locator('[data-part="wall-fixture"] [data-ep-panel]').first().waitFor();
    expect((await violations(page)).wall, "WALL phải bắt được 3 panel cùng hàng").toBeGreaterThanOrEqual(3);
  });
});

test.describe("primitives in panel", () => {
  test("DataTable, ActionList, Tabs, DefinitionList: gốc không viền / bóng / bo góc riêng; Composer: khung bo góc, không bóng", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await page.goto("/dev/ui");
    const subtle = await resolved(page, "color", "var(--ep-surface-subtle)");
    const rule = await resolved(page, "color", "var(--ep-rule)");
    const root = (name: string, sel: string) => cell(page, name).locator(sel).first().evaluate((el) => { const c = getComputedStyle(el); return { bt: c.borderTopWidth, sh: c.boxShadow, r: c.borderTopLeftRadius }; });
    for (const [name, sel] of [["DataTable trong panel", "[data-ep-panel] > *"], ["ActionList trong panel", "ul"], ["Tabs + DefinitionList trong panel", '[role="tablist"]'], ["Tabs + DefinitionList trong panel", "dl"]] as const) {
      expect(await root(name, sel), `${name} · ${sel}`).toMatchObject({ bt: "0px", sh: "none", r: "0px" });
    }
    const th = await cell(page, "DataTable trong panel").locator("th").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(th, "đầu bảng nền --ep-surface-subtle, không phải canvas").toBe(subtle);
    const comp = await cell(page, "Composer trong panel").locator("textarea").first().evaluate((el) => { const box = el.closest("form") as HTMLElement; const c = getComputedStyle(box); return { bt: c.borderTopWidth, bc: c.borderTopColor, sh: c.boxShadow, r: c.borderTopLeftRadius }; });
    expect(comp).toMatchObject({ bt: "1px", bc: rule, sh: "none", r: await resolved(page, "borderTopLeftRadius", "var(--ep-radius-lg)") });
  });
  test("/dev/ui#panel: AUDIT sạch ở 1440 và 390 px", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "tự đặt bề rộng");
    const { AUDIT_SRC } = await loadAudit();
    await page.goto("/dev/ui");
    for (const w of [1440, 390]) {
      await page.setViewportSize({ width: w, height: 900 });
      const a = await runAudit(page, AUDIT_SRC);
      expect(a.ox, `tràn ngang ở ${w}`).toBe(0);
      const over = await page.locator('[data-part="panel-cell"]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.getAttribute("data-cell")));
      expect(over, `ô tràn ở ${w}`).toEqual([]);
    }
  });
});

test.describe("token only", () => {
  test("ghi đè token → canvas, panel, ô nhấn và viền đổi đúng", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await page.goto("/dev/ui");
    await page.evaluate(() => {
      const r = document.documentElement.style;
      r.setProperty("--ep-canvas", "rgb(1, 2, 3)");
      r.setProperty("--ep-surface", "rgb(4, 5, 6)");
      r.setProperty("--ep-surface-strong", "rgb(7, 8, 9)");
      r.setProperty("--ep-panel-border", "rgb(10, 11, 12)");
    });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(1, 2, 3)");
    const p = await cell(page, "1 ô nhấn").locator("[data-ep-panel]").first().evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, bc: c.borderTopColor }; });
    expect(p.bg).toBe("rgb(4, 5, 6)");
    expect(p.bc).toBe("rgb(10, 11, 12)");
    expect(await cell(page, "1 ô nhấn").locator('[data-tone="strong"]').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(7, 8, 9)");
  });
});

// US-UI-03 AC5 — khung đăng nhập: nền canvas, MỘT Panel ≤ 440 px giữa trang, h1 NGOÀI panel ngay trên nó; ở 375 px panel cách mép 12 px.
const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password?token=x", "/verify-email?token=x", "/invite/x"];
test.describe("auth shell", () => {
  for (const route of AUTH_ROUTES) {
    test(`${route}: một Panel, h1 ngoài panel, NEST = 0, TITLE = 0`, async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "tự đặt bề rộng");
      const { AUDIT_SRC } = await loadAudit();
      for (const w of [1440, 1024, 375, 719, 720]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(route);
        await page.locator("[data-ep-panel]").first().waitFor();
        const m = await page.evaluate(() => {
          const panels = [...document.querySelectorAll<HTMLElement>("[data-ep-panel]")];
          const r = panels[0].getBoundingClientRect();
          const h1 = document.querySelector("h1");
          return {
            panels: panels.length,
            nested: document.querySelectorAll("[data-ep-panel] [data-ep-panel]").length,
            inside: document.querySelectorAll("[data-ep-panel] h1, [data-ep-panel] h2").length,
            h1Before: !!h1 && (h1.closest("[data-ep-page-header]")?.nextElementSibling ?? h1.nextElementSibling) === panels[0],
            width: r.width,
            left: r.left,
            right: window.innerWidth - r.right,
            primary: document.querySelectorAll("[data-variant=primary]").length,
            bg: getComputedStyle(document.querySelector("main")!).backgroundColor,
            border: getComputedStyle(panels[0]).borderTopWidth,
            shadow: getComputedStyle(panels[0]).boxShadow,
          };
        });
        expect(m, `${route}@${w}`).toMatchObject({ panels: 1, nested: 0, inside: 0, h1Before: true });
        expect(m.border).toBe(w < 720 ? "0px" : "1px");
        expect(m.shadow).toBe("none");
        expect(m.width).toBeLessThanOrEqual(440);
        expect(m.primary).toBeLessThanOrEqual(1);
        expect(await rgbOf(page, m.bg)).toBe(await rgbOf(page, "var(--ep-canvas)"));
        if (w === 375) {
          expect(m.left).toBeCloseTo(12, 0);
          expect(m.right).toBeCloseTo(12, 0);
        }
        const a = await runAudit(page, AUDIT_SRC);
        expect({ ox: a.ox, cut: a.cut }, `AUDIT ${route}@${w}`).toEqual({ ox: 0, cut: [] });
      }
    });
  }
});

// ───────── US-UI-04 — Sinh viên ─────────
const STUDENT_ROUTES = [...new Set([...routesFor("student"), "/settings", "/join/ABC123"])];
const WIDTHS = [1440, 1024, 375] as const;
const heightFor = (w: number) => (w === 375 ? 812 : 900);

test.describe("student home", () => {
  for (const w of WIDTHS) {
    test(`/ @${w}: 2 Panel vùng (Việc nên làm tiếp, Hôm nay), NEST/TITLE/WALL = 0, STRONG ≤ 1, một cột ở 375`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "đo cả ba bề rộng trong một ca");
      await asDemo(context, "student");
      const course = { id: "00000000-0000-7000-8000-00000000c001", class_code: "761987" };
      const today = {
        no_course: false, email_verified: true, continue: [],
        recommended: { id: "r1", kind: "EXAM_OPEN", title: "Làm bài thi Tuần 9", reason: "Bài thi đóng lúc 21:00 hôm nay.", urgency: "high", href: "/exams", course: null, estimate_minutes: 45 },
        timeline: [{ at: "2026-10-15T02:00:00Z", ends_at: "2026-10-15T04:30:00Z", title: "Buổi 10 · An ninh mạng", place: "P.302", state: "NOW", course }],
      };
      for (const url of ["**/api/v1/me/today**", "**/api/v1/courses/*/today**"]) await page.route(url, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" }, body: JSON.stringify(today) }));
      await page.setViewportSize({ width: w, height: heightFor(w) });
      await page.goto("/");
      await page.getByRole("heading", { name: "Hôm nay", level: 2 }).waitFor();
      const v = await violations(page);
      expect(v).toMatchObject({ nest: 0, title: 0, wall: 0, strongNested: 0 });
      expect(v.strongMax).toBeLessThanOrEqual(1);
      expect(v.panels, "đúng 2 Panel vùng").toBe(2);
      expect(v.h2).toEqual(["Việc nên làm tiếp", "Hôm nay"]);
      const kpi = await page.locator("main [data-part=kpi], main [data-tone=strong]").count();
      expect(kpi, "không ô số liệu ở đầu trang").toBeLessThanOrEqual(1);
      if (w === 375) {
        const lefts = await page.locator("main > div > [data-ep-panel], main [data-ep-panel]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
        expect(new Set(lefts).size, "một cột ở 375 px").toBe(1);
      }
    });
  }
});

// Lỗi tải cả vùng thay CHỖ panel bằng một role=alert rộng bằng cột (DESIGN §23.5): route chưa có dữ liệu mô phỏng không có Panel nào
const regionFault = async (page: import("@playwright/test").Page) => (await page.locator("main [role=alert]").count()) === 1;

// P-11-337: Chat đã bỏ Panel theo S13; chỉ đo sau khi hội thoại và ô soạn đã tải.
async function waitForFlatChat(page: Page) {
  const thread = page.locator("main [data-part=chat-thread]");
  await expect(thread).toBeVisible();
  await expect(thread.locator('[role=group][aria-busy=true]')).toHaveCount(0);
  await expect(page.locator("main [data-part=chat-composer] form")).toBeVisible();
}

test.describe("student routes", () => {
  test("16 route Sinh viên: /chat phẳng, các màn khác giữ Panel, NEST/WALL = 0, STRONG ≤ 3, không tràn ngang ở 1440 và 1024", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    test.setTimeout(180_000);
    await asDemo(context, "student");
    await mockMe(page); // #32(B): /me thật cần ba API me/* giả
    await practiceApi(page); // /practice, /practice/history là màn thật (sprint 10): gateway giả theo hợp đồng
    await page.route(/\/api\/v1\/courses\/[^/]+\/exams(\?|$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" }, body: JSON.stringify({ items: [], next_cursor: null }) }));
    const bad: string[] = [];
    for (const w of [1440, 1024]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const route of STUDENT_ROUTES) {
        await page.goto(route);
        await page.locator("main").first().waitFor();
        await page.locator("main:not([aria-busy]) h1").first().waitFor(); // màn nạp lười (next/dynamic): chờ tiêu đề của chính màn, không chỉ khung main
        if (route === "/chat") await waitForFlatChat(page);
        const v = await violations(page);
        const badPanels = route === "/chat" ? v.panels !== 0 : v.panels < 1 && !(await regionFault(page));
        if (badPanels || v.nest || v.title || v.wall || v.strongOver || v.sw > v.vw) bad.push(`${route}@${w}: ${JSON.stringify({ ...v, left: undefined, right: undefined })}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

test.describe("student mock routes", () => {
  test("/chat ngoài Panel; /threads, /threads/[id], /practice/[id], /me, /calendar: Panel đúng chỗ", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    test.setTimeout(120_000);
    await asDemo(context, "student");
    await mockMe(page); // #32(B): /me thật cần ba API me/* giả
    await practiceApi(page); // /practice, /practice/history là màn thật (sprint 10): gateway giả theo hợp đồng
    await page.goto("/chat");
    await expect(page.locator("[data-part=chat-thread]")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Câu hỏi của bạn" })).toBeVisible();
    await expect(page.locator("main [data-ep-panel]")).toHaveCount(0);
    const T = `/courses/${COURSE}/threads`;
    await threadApi(page, { [`GET ${T}`]: json({ items: [threadRow()], next_cursor: null }), [`GET ${T}/${TID}`]: json(threadView()), [`GET ${T}/${TID}/similar`]: json({ items: [] }) });
    await page.goto("/threads");
    await page.locator("[data-part=thread-list]").waitFor();
    expect(await page.locator("[data-part=thread-list]").evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
    expect(await page.getByRole("search").evaluate((e) => !!e.closest("[data-ep-panel]")), "bộ lọc ngoài panel").toBe(false);
    await page.goto(`/threads/${TID}`);
    await page.locator("[data-part=thread-question]").waitFor();
    expect(await page.locator("[data-part=thread-question]").evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
    await page.goto("/practice/history");
    await page.locator("main [data-ep-panel]:visible").first().waitFor();
    expect((await violations(page)).panels).toBeGreaterThanOrEqual(1);
    await page.goto("/me");
    await page.locator("main [data-ep-panel]:visible").first().waitFor();
    const me = await violations(page);
    expect(me.strongMax).toBeLessThanOrEqual(3);
    expect(me.wall).toBe(0);
    await page.goto("/calendar");
    await page.locator("main [data-ep-panel]:visible").first().waitFor();
    expect((await violations(page)).panels).toBeGreaterThanOrEqual(1);
  });
});

test("Inbox 390 px: chấm trạng thái cùng dòng tên sinh viên", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile", "ảnh mốc hẹp 390");
  await page.setViewportSize({ width: 390, height: 844 });
  await asDemo(context, "teacher");
  await page.goto("/inbox");
  const row = page.getByRole("button", { name: /Sinh Viên Thử/ });
  const name = row.getByText("Sinh Viên Thử", { exact: true });
  const dot = row.locator("[data-ep-action-dot]");
  await expect(dot).toBeVisible();
  await expect(name).toBeVisible();
  const a = (await dot.boundingBox())!;
  const b = (await name.boundingBox())!;
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  expect(a.y + a.height / 2).toBeGreaterThanOrEqual(b.y);
  expect(a.y + a.height / 2).toBeLessThanOrEqual(b.y + b.height);
});

test("K2: hai Panel anh em cách 32 px dưới 720; 720 giữ 24 px", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo ba kích thước một lần");
  await page.goto("/dev/ui#panel");
  const panels = cell(page, "Hai Panel xếp dọc").locator("[data-ep-panel]:visible");
  await expect(panels).toHaveCount(2);
  // Panel chỉ có quy tắc xếp liền dưới 720; fixture giữ khoảng bố cục space-6 của mẫu K2 cũ ở 720.
  for (const [width, gap] of [[375, 32], [719, 32], [720, 24]]) {
    await page.setViewportSize({ width, height: 900 });
    const bottom = (await panels.nth(0).boundingBox())!;
    const next = (await panels.nth(1).boundingBox())!;
    expect(next.y - bottom.y - bottom.height, `${width}px`).toBeCloseTo(gap, 0);
  }
});

test("S04-1: chi tiết Hỏi đáp có một Panel, bốn phần và ba đường kẻ 1 px", async ({ page, context }) => {
  await asDemo(context, "student");
  const path = `/courses/${COURSE}/threads/${TID}`;
  await threadApi(page, {
    [`GET ${path}`]: json(threadView([aiPost()])),
    [`GET ${path}/similar`]: json({ items: [{ id: "x9", title: "Câu gần giống" }] }),
  });
  await page.goto(`/threads/${TID}`);
  const panel = page.locator("main [data-ep-panel]");
  await expect(panel).toHaveCount(1);
  const section = panel.locator(":scope > [data-ep-panel-section]");
  await expect(section).toHaveCount(4);
  await expect(section.nth(0).locator("[data-part=thread-question]")).toBeVisible();
  await expect(section.nth(1).locator("[data-part=thread-posts]")).toBeVisible();
  await expect(section.nth(2).getByLabel("Bình luận")).toBeVisible();
  await expect(section.nth(3).getByRole("link", { name: "Câu gần giống" })).toBeVisible();
  expect(await section.evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopWidth))).toEqual(["0px", "1px", "1px", "1px"]);
});

test.describe("exams student", () => {
  test("/exams: số Panel = số nhóm có dữ liệu; hàng không có Panel; tiêu đề nhóm ngoài panel; rỗng = một Panel", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "student");
    const row = (id: string, title: string, status: string, my: unknown, score: string | null) => ({ id, title, status, my_attempt: my, my_score: score, instructions: null, kind: "MCQ", duration_minutes: 45, max_score: "10.00", opens_at: "2026-12-01T01:00:00Z", closes_at: "2026-12-01T03:00:00Z" });
    const rows = [
      row("s-1", "Tuần 9", "OPEN", null, null),
      row("s-3", "Tuần 10", "SCHEDULED", null, null),
      row("s-4", "Tuần 8", "PUBLISHED", { id: "a-2", status: "GRADED", deadline_at: "2026-11-24T02:00:00Z", submitted_at: "2026-11-24T01:50:00Z" }, "8.50"),
    ];
    let body = rows;
    await page.route(/\/api\/v1\/courses\/[^/]+\/exams(\?|$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" }, body: JSON.stringify({ items: body, next_cursor: null }) }));
    await page.goto("/exams");
    await page.getByRole("heading", { name: "Đang mở", level: 2 }).waitFor();
    const v = await violations(page);
    expect(v.panels).toBe(3);
    expect(v).toMatchObject({ nest: 0, title: 0, wall: 0 });
    expect(await page.locator("main [data-ep-panel] li [data-ep-panel]").count()).toBe(0);
    for (const g of ["Đang mở", "Sắp tới", "Đã có điểm"]) expect(v.h2).toContain(g);
    body = [];
    await page.goto("/exams");
    await page.getByText("Chưa có bài thi", { exact: true }).waitFor();
    expect((await violations(page)).panels).toBe(1);
  });
});

test.describe("take states", () => {
  const STATES: Array<[TakeKind, string]> = [["intro", "Bắt đầu làm bài"], ["running", "Câu 1/3"], ["submitted", "Điểm sẽ hiện khi bài thi đóng với cả lớp"], ["published", "7,75 / 10,00"]];
  for (const [kind, marker] of STATES) {
    for (const w of WIDTHS) {
      test(`${kind} @${w}: Panel đúng chỗ, NEST/TITLE = 0, thanh trên không phải Panel, AUDIT sạch`, async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "đo cả ba bề rộng trong một ca");
        await mockTake(page, kind);
        await page.setViewportSize({ width: w, height: heightFor(w) });
        await page.goto(`/exams/${TAKE_EXAM}/take?course=${TAKE_COURSE}`);
        await page.getByText(marker, { exact: false }).first().waitFor();
        const v = await violations(page);
        expect(v, `${kind}@${w}`).toMatchObject({ nest: 0, title: 0, wall: 0, strongNested: 0 });
        expect(v.panels).toBeGreaterThanOrEqual(1);
        expect(v.strongMax).toBeLessThanOrEqual(3);
        if (kind === "running") {
          const bar = await page.locator("[data-part=take-bar], header").filter({ has: page.getByRole("timer") }).first().evaluate((e) => ({ panel: !!e.closest("[data-ep-panel]") || e.hasAttribute("data-ep-panel") }));
          expect(bar.panel, "thanh trên cố định không phải Panel").toBe(false);
          expect(await page.getByRole("radio").first().evaluate((e) => !!e.closest("[data-ep-panel]")), "câu hỏi trong Panel").toBe(true);
        }
        const { AUDIT_SRC } = await loadAudit();
        const a = await runAudit(page, AUDIT_SRC);
        expect({ ox: a.ox, cut: a.cut }, `AUDIT ${kind}@${w}`).toEqual({ ox: 0, cut: [] });
      });
    }
  }
});

test.describe("join|settings", () => {
  for (const route of ["/join", "/join/ABC123", "/settings"]) {
    test(`${route}: Panel chứa biểu mẫu, một nút chính, NEST/TITLE = 0`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "đo một lần");
      await asDemo(context, "student");
      await page.goto(route);
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      const v = await violations(page);
      expect(v).toMatchObject({ nest: 0, title: 0, wall: 0 });
      expect(v.panels).toBeGreaterThanOrEqual(1);
      expect(await page.locator("main [data-variant=primary]:visible").count()).toBeLessThanOrEqual(route === "/settings" ? 3 : 1);
      expect(await page.locator("main form, main input").first().evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
    });
  }
});

test.describe("mobile gutter", () => {
  for (const w of [375, 390]) {
    test(`mọi Panel con của main cách mép viewport đúng 16 px @${w}; AUDIT + vùng chạm sạch`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "đo cả hai bề rộng");
      test.setTimeout(180_000);
      await asDemo(context, "student");
      await mockMe(page); // #33: /me thật cần ba API me/* giả
      await practiceApi(page); // /practice, /practice/history là màn thật (sprint 10): gateway giả theo hợp đồng
      await page.route(/\/api\/v1\/courses\/[^/]+\/exams(\?|$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" }, body: JSON.stringify({ items: [], next_cursor: null }) }));
      await page.setViewportSize({ width: w, height: 844 });
      const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
      const bad: string[] = [];
      for (const route of STUDENT_ROUTES) {
        await page.goto(route);
        if (route === "/chat") {
          await waitForFlatChat(page);
          await expect(page.locator("main [data-ep-panel]")).toHaveCount(0);
          const split = page.locator('main [data-ep-split="list-detail"]').filter({ has: page.locator("[data-part=chat-pane]") });
          const { x, width } = (await split.boundingBox())!;
          expect(Math.abs(x - 16), `/chat@${w} lề trái`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(w - x - width - 16), `/chat@${w} lề phải`).toBeLessThanOrEqual(0.5);
        } else {
          await page.locator("main [data-ep-panel]:visible, main [role=alert]").first().waitFor();
          const v = await violations(page);
          const off = v.left.concat(v.right).filter((x) => Math.abs(x - 16) > 0.5);
          if (off.length) bad.push(`${route}@${w} lề: ${JSON.stringify({ left: v.left, right: v.right })}`);
        }
        const a = await runAudit(page, AUDIT_SRC);
        if (a.ox || a.cut.length) bad.push(`${route}@${w} AUDIT ${JSON.stringify({ ox: a.ox, cut: a.cut })}`);
        if (w === 375) {
          const t = await page.evaluate(TOUCH_SRC);
          if (Array.isArray(t) && t.length) bad.push(`${route}@${w} TOUCH ${JSON.stringify(t).slice(0, 200)}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
});

// ───────── US-UI-05 — Giảng viên / TA ─────────
const STAFF_ROLES = ["teacher", "ta"] as const;
const STAFF_ROUTES = (role: (typeof STAFF_ROLES)[number]) => [...new Set([...routesFor(role), `/grading/${SUB_B}`, "/settings", "/class/settings", `/exams/${STAFF_EXAM}`, `/exams/${STAFF_EXAM}/results`, ...(role === "teacher" ? [`/exams/${STAFF_EXAM}/similarity`, "/gradebook/scheme"] : [])])];
const okCors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };

async function staffToday(page: Page) {
  const course = { id: "00000000-0000-7000-8000-00000000c001", class_code: "761987" };
  const body = {
    count: 2,
    actions: [
      { id: "a1", kind: "COURSE_SETUP", title: "Thiết lập lớp mới · 761987", reason: "Xong 1/4 bước.", urgency: "high", href: "/class/settings", course, steps: [] },
      { id: "a2", kind: "JOIN_REQUESTS", title: "3 yêu cầu vào lớp", reason: "Sinh viên chờ duyệt.", urgency: "normal", href: "/class/members", course },
    ],
    attention: [{ student: { id: "00000000-0000-7000-8000-00000000b001", full_name: "Sinh viên cần chú ý" }, course, reason: "Vắng 3 buổi" }],
    attention_total: 1,
    upcoming: [{ at: "2026-10-15T02:00:00Z", title: "Buổi 10 · An ninh mạng", place: "P.302", course }],
  };
  for (const url of ["**/api/v1/me/today**", "**/api/v1/courses/*/today**"]) await page.route(url, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: okCors, body: JSON.stringify(body) }));
}

test.describe("staff home", () => {
  for (const role of STAFF_ROLES) {
    for (const w of [1440, 1024]) {
      test(`/ ${role} @${w}: nhóm việc (h3) | hai phần ở cột phụ, NEST/TITLE/WALL = 0, STRONG ≤ 1, không ô số liệu`, async ({ page, context }, info) => {
        test.skip(info.project.name !== "desktop", "đo cả hai bề rộng trong một ca");
        await asDemo(context, role);
        await staffToday(page);
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto("/");
        await page.getByRole("heading", { name: "Sắp tới", level: 3 }).waitFor();
        const v = await violations(page);
        expect(v).toMatchObject({ nest: 0, title: 0, wall: 0, strongNested: 0, panels: 1 }); // S09-10, P-11-314
        const side = page.locator("main [data-part=today-aside]");
        await expect(side.getByRole("heading", { level: 3 })).toHaveText(["Lớp cần chú ý", "Sắp tới"]);
        const aside = (await side.boundingBox())!;
        const panel = (await page.locator("main [data-ep-panel]").boundingBox())!;
        if (w >= 1100) {
          expect(aside.x).toBeGreaterThanOrEqual(panel.x + panel.width);
          expect(Math.abs(aside.y - panel.y)).toBeLessThanOrEqual(1);
        } else {
          expect(aside.y).toBeGreaterThanOrEqual(panel.y + panel.height);
          expect(Math.abs(aside.x - panel.x)).toBeLessThanOrEqual(1);
        }
        expect(v.strongMax).toBeLessThanOrEqual(1);
        expect(v.h2).toEqual([]); // US-UX91-10 AC3: khối "Việc cần xử lý" trùng tiêu đề trang đã bỏ; mục phụ là PanelSection (h3)
        expect(await page.locator("main [data-part=kpi]").count()).toBe(0);
      });
    }
  }
});

test.describe("members", () => {
  test("/class/members: Tabs ngoài panel; mỗi tab đúng 1 Panel; STRONG ≤ 3; NEST = 0", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page);
    await page.goto("/class/members");
    for (const tab of ["Thành viên", "Chờ duyệt", "Trợ giảng", "Nhập danh sách"]) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      const v = await violations(page);
      expect(v, tab).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0 });
      expect(v.strongMax).toBeLessThanOrEqual(3);
      expect(await page.getByRole("tablist").evaluate((e) => !!e.closest("[data-ep-panel]")), `${tab}: Tabs ngoài panel`).toBe(false);
    }
    expect(await page.locator("main [data-ep-panel-section]").count(), "nạp danh sách: PanelSection").toBeGreaterThanOrEqual(1);
  });
});

test.describe("exams staff", () => {
  test("/exams Staff: số Panel = số nhóm có dữ liệu; một nút chính; h2 ngoài panel; rỗng = 1 Panel", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page);
    await page.goto("/exams");
    await page.getByRole("heading", { name: "Đang mở", level: 2 }).waitFor();
    const v = await violations(page);
    expect(v).toMatchObject({ nest: 0, title: 0, wall: 0 });
    expect(v.panels).toBe(v.h2.length);
    expect(v.panels).toBeGreaterThanOrEqual(3);
    expect(await page.locator("main [data-ep-panel] li [data-ep-panel]").count()).toBe(0);
    expect(await page.locator("main [data-variant=primary]:visible").count(), "một nút chính").toBe(1);
  });
});

test.describe("exams empty", () => {
  test("QC B1: /exams rỗng (Giảng viên và Sinh viên) = đúng 1 Panel + EmptyState; Staff có nút `Tạo bài thi`", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page, { emptyExams: true });
    await page.goto("/exams");
    await page.getByText("Chưa có bài thi nào").first().waitFor();
    expect(await violations(page)).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0 });
    expect(await page.getByText("Chưa có bài thi nào").first().evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
    await expect(page.getByRole("button", { name: "Tạo bài thi" }), "chỉ nút ở đầu trang, rỗng không lặp").toHaveCount(1); // §23.2 E4
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const sv = await context.browser()!.newContext({ baseURL: BASE_URL });
    const sp = await sv.newPage();
    await asDemo(sv, "student");
    await sp.route(/\/api\/v1\/courses\/[^/]+\/exams(\?|$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: okCors, body: JSON.stringify({ items: [], next_cursor: null }) }));
    await sp.goto("/exams");
    await sp.getByText("Chưa có bài thi", { exact: true }).waitFor();
    expect(await violations(sp)).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0 });
    await sv.close();
  });
});

test.describe("exam editor", () => {
  test("/exams/[id]: Tabs ngoài; mỗi tab 1 Panel; NEST = 0 kể cả khi mở Drawer; tổng điểm là 1 ô nhấn; Panel không là hậu duệ của Drawer", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page);
    await page.goto(`/exams/${STAFF_DRAFT}`);
    for (const [tab, strong] of [["Thông tin", 0], ["Câu hỏi", 1], ["Xem trước", 0]] as const) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      const v = await violations(page);
      expect(v, tab).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0, strongMax: strong });
      expect(await page.getByRole("tablist").evaluate((e) => !!e.closest("[data-ep-panel]")), `${tab}: Tabs ngoài panel`).toBe(false);
    }
    await page.getByRole("tab", { name: /^Thông tin/ }).click();
    expect(await page.locator("main [data-ep-panel-section]").count(), "Thông tin: PanelSection").toBeGreaterThanOrEqual(4);
    await page.getByRole("tab", { name: /^Câu hỏi/ }).click();
    await page.getByRole("button", { name: "Thêm câu từ ngân hàng" }).click();
    await page.getByRole("dialog").waitFor();
    const inDrawer = await page.evaluate(() => document.querySelectorAll('[role="dialog"] [data-ep-panel]').length);
    expect(inDrawer, "Drawer không chứa Panel").toBe(0);
    expect((await violations(page)).nest).toBe(0);
  });
});

test.describe("questions", () => {
  test("/questions: Toolbar + bảng trong 1 Panel, 1 nút chính; hàng mở Drawer không chứa Panel", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page);
    await page.goto("/questions");
    await page.getByRole("table").first().waitFor();
    const v = await violations(page);
    expect(v).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0 });
    expect(await page.getByRole("table").first().evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
    expect(await page.getByRole("searchbox").first().evaluate((e) => !!e.closest("[data-ep-panel]")), "Toolbar trong panel").toBe(true);
    expect(await page.locator("main [data-variant=primary]:visible").count()).toBe(1);
  });
});

test.describe("exam results|similarity", () => {
  test("results: 1 Panel, Tabs ngoài, tab Nghi giống nhau chỉ Giảng viên; similarity: bảng cặp 1 Panel, hai khối mã là 2 ô strong ≥ 1024", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await mockStaffApi(page);
    await page.goto(`/exams/${STAFF_EXAM}/results`);
    await page.getByRole("grid").first().waitFor(); // bảng kết quả ảo hoá = role=grid
    expect(await violations(page)).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0 });
    expect(await page.getByRole("tablist").evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(false);
    await expect(page.getByRole("tab", { name: "Nghi giống nhau" })).toBeVisible();
    await page.goto(`/exams/${STAFF_EXAM}/similarity`);
    await page.getByRole("table").first().waitFor();
    expect(await violations(page)).toMatchObject({ panels: 1, nest: 0, title: 0, strongMax: 0 });
    await page.getByRole("row", { name: /Tính tổng|Sinh viên 1/ }).first().click();
    await page.locator("[data-part=pair-view]").waitFor();
    const v = await violations(page);
    expect(v).toMatchObject({ panels: 1, nest: 0, strongMax: 2, strongNested: 0 });
    expect(await page.locator("[data-part=similarity-note]").innerText()).toMatch(/Độ giống chỉ là gợi ý/);
    // TA: không có tab Nghi giống nhau
    const ta = await context.browser()!.newContext({ baseURL: BASE_URL });
    const tp = await ta.newPage();
    await asDemo(ta, "ta");
    await mockStaffApi(tp);
    await tp.goto(`/exams/${STAFF_EXAM}/results`);
    await tp.getByRole("grid").first().waitFor();
    await expect(tp.getByRole("tab", { name: "Nghi giống nhau" })).toHaveCount(0);
    await ta.close();
  });
});

test.describe("staff routes", () => {
  for (const role of STAFF_ROLES) {
    test(`bảng 7.2 × vai ${role}: main ≥ 1 Panel, h1/h2 ngoài panel, NEST/WALL = 0, STRONG ≤ 3, không tràn ngang ở 1440 và 1024`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "đo một lần");
      test.setTimeout(240_000);
      await asDemo(context, role);
      await mockStaffApi(page);
      await mockLlmApi(page);
      await staffToday(page);
      const bad: string[] = [];
      for (const w of [1440, 1024]) {
        await page.setViewportSize({ width: w, height: 900 });
        for (const route of STAFF_ROUTES(role)) {
          await page.goto(route);
          await page.locator("main").first().waitFor();
          await page.locator("main:not([aria-busy]) h1").first().waitFor(); // màn nạp lười (next/dynamic): chờ tiêu đề của chính màn, không chỉ khung main
          await page.waitForTimeout(250);
          const v = await violations(page);
          const allowNone = route === `/exams/${STAFF_EXAM}/similarity` && role === "ta"; // TA: màn chặn quyền, không có panel
          if ((v.panels < 1 && !allowNone && !(await regionFault(page))) || v.nest || v.title || v.wall || v.strongOver || v.sw > v.vw) bad.push(`${role} ${route}@${w}: ${JSON.stringify({ ...v, left: undefined, right: undefined })}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
  test("/grading/[submissionId]: bài + rubric = 2 Panel cạnh nhau, không lồng", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    await gradingApi(page); // US-P7-08: màn duyệt dùng API thật
    await page.goto(`/grading/${SUB_B}`);
    await page.locator("main [data-ep-panel]:visible").nth(1).waitFor();
    const g = await violations(page);
    expect(g).toMatchObject({ panels: 2, nest: 0, title: 0, wall: 0 });
    expect(Math.abs(g.left[0] - g.left[1]), "hai Panel cạnh nhau").toBeGreaterThan(300);
  });
  test("/attendance và /inbox ở 375: không tràn ngang, không bị cắt, vùng chạm ≥ 44 px, Panel cách mép 16 px", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    await asDemo(context, "teacher");
    // /attendance lee chính sách điểm danh bằng mã của lớp trước khi dựng lưới (10.8): mặc định tắt
    await page.route("**/api/v1/courses/*", (r) => (r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true" }, body: JSON.stringify({ attendance: { self_checkin: false, rotate_seconds: 10, late_after_min: 15, require: "WEB", geo_check: false } }) }) : r.fallback()));
    await page.setViewportSize({ width: 375, height: 812 });
    const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
    for (const route of ["/attendance", "/inbox"]) {
      await page.goto(route);
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      const a = await runAudit(page, AUDIT_SRC);
      expect({ ox: a.ox, cut: a.cut }, `AUDIT ${route}`).toEqual({ ox: 0, cut: [] });
      const t = await page.evaluate(TOUCH_SRC);
      expect(Array.isArray(t) ? t.filter((x: { text?: string }) => !String(x?.text ?? JSON.stringify(x)).includes("Bỏ qua điều hướng")) : t, `TOUCH ${route}`).toEqual([]);
      const v = await violations(page);
      expect(v.left.concat(v.right).filter((x) => Math.abs(x - 16) > 0.5), `lề ${route}`).toEqual([]);
    }
  });
});

// ───────── US-UI-06 — Admin ─────────
async function adminSetup(page: Page, context: Parameters<typeof asDemo>[0]) {
  await asDemo(context, "admin");
  await mockAdminApi(page);
  await mockLlmApi(page);
}

test("K2: tại 719 Panel bỏ khung; từ 720 giữ đệm 24px, không bóng ở cả hai", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "đo hai kích thước một lần");
  await adminSetup(page, context);
  await page.goto("/admin/courses");
  const panel = page.locator("main [data-ep-panel]:visible").first();
  for (const width of [719, 720]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(panel).toHaveCSS("box-shadow", "none");
    await expect(panel).toHaveCSS("border-top-width", width === 719 ? "0px" : "1px");
    await expect(panel).toHaveCSS("padding-inline-start", width === 719 ? "0px" : "24px");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test.describe("admin users", () => {
  test("/admin/users: 1 Panel (Toolbar + bảng), 1 nút chính, NEST / TITLE / WALL = 0, AUDIT sạch ở 1440 / 1024 / 375", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo cả ba bề rộng trong một ca");
    await adminSetup(page, context);
    const { AUDIT_SRC } = await loadAudit();
    for (const w of [1440, 1024, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto("/admin/users");
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      expect(await violations(page), `@${w}`).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0, strongMax: 0 });
      expect(await page.locator("main table").first().evaluate((e) => !!e.closest("[data-ep-panel]"))).toBe(true);
      expect(await page.getByRole("searchbox").or(page.getByLabel("Tìm người dùng")).first().evaluate((e) => !!e.closest("[data-ep-panel]")), "Toolbar trong panel").toBe(true);
      expect(await page.locator("main [data-variant=primary]:visible").count()).toBe(1);
      const a = await runAudit(page, AUDIT_SRC);
      expect({ ox: a.ox, cut: a.cut }, `AUDIT @${w}`).toEqual({ ox: 0, cut: [] });
    }
  });
});

test.describe("admin courses", () => {
  test("/admin/courses: 1 Panel, 1 nút chính, không nội dung lớp; AUDIT sạch ở 1440 / 1024 / 375", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo cả ba bề rộng trong một ca");
    await adminSetup(page, context);
    const { AUDIT_SRC } = await loadAudit();
    for (const w of [1440, 1024, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto("/admin/courses");
      await page.locator("main [data-ep-panel]:visible").first().waitFor();
      expect(await violations(page), `@${w}`).toMatchObject({ panels: 1, nest: 0, title: 0, wall: 0, strongMax: 0 });
      expect(await page.locator("main [data-variant=primary]:visible").count()).toBe(1);
      const a = await runAudit(page, AUDIT_SRC);
      expect({ ox: a.ox, cut: a.cut }, `AUDIT @${w}`).toEqual({ ox: 0, cut: [] });
    }
    expect(await page.locator("main").innerText()).not.toMatch(/mã tham gia|AN7K2MQ|bài thi|chat riêng/i);
  });
});

test.describe("settings llm", () => {
  test("/settings/llm: mỗi vùng tiêu đề ngoài + 1 Panel, khoá API che, AUDIT sạch ở 1440 / 1024 / 375", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo cả ba bề rộng trong một ca");
    await adminSetup(page, context);
    const { AUDIT_SRC } = await loadAudit();
    for (const w of [1440, 1024, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto("/settings/llm");
      await page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 }).waitFor();
      const v = await violations(page);
      expect(v, `@${w}`).toMatchObject({ nest: 0, title: 0, wall: 0 });
      expect(v.panels, "mỗi vùng một Panel").toBe(v.h2.length);
      expect(v.strongMax).toBeLessThanOrEqual(3);
      const a = await runAudit(page, AUDIT_SRC);
      expect({ ox: a.ox, cut: a.cut }, `AUDIT @${w}`).toEqual({ ox: 0, cut: [] });
    }
    expect(await page.locator("main").innerText()).not.toMatch(/sk-[A-Za-z0-9]|api_key/i);
  });
});

test.describe("admin routes", () => {
  test("bảng 7.2 × vai admin: Panel trừ Hôm nay rỗng, TITLE / NEST / WALL = 0, STRONG ≤ 3, không tràn ngang ở 1440 và 1024", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    test.setTimeout(180_000);
    await adminSetup(page, context);
    // P-11-335: không dùng trạng thái lỗi/loading làm dữ liệu của trang Quan sát AI.
    for (const [endpoint, body] of Object.entries({
      summary: {
        window: "24h",
        totals: { requests: 481, p50_ms: 200, p95_ms: 800, errors: 0, error_rate: 0, fallbacks: 0, fallback_rate: 0, cost: "200", pii_masked: 0, window_seconds: 86400 },
        grading: { jobs_total: { QUEUED: 0, RUNNING: 0, DONE: 0, FAILED: 0 }, queue_depth: 0, dead_total: 0, duration_p50_s: 0, duration_p95_s: 0 },
        days: [], tasks: [],
      },
      decision: { gates: [{
        gate: "CHAT_ROUTING", state: "on", courses_enabled: 1, courses_total: 2,
        calls: 17, fast_pct: 100, fallback_pct: 0, fail_closed_pct: 0, p50_ms: 150, p95_ms: 240, error_pct: 0, cost_vnd: "200",
      }] },
      requests: { items: [{
        id: "00000000-0000-7000-8000-0000000b0001", at: "2026-10-29T02:10:00Z", task: "CHAT", lane: "INTERACTIVE",
        provider: "fixture-provider", model: "fixture-model", latency_ms: 200, status: "ok", error_kind: null,
        degraded: false, fallback_index: 0, pii_masked_count: 0, course_id: null, course_code: null,
      }], next_cursor: null },
    })) {
      await page.route(`**/api/v1/admin/observability/${endpoint}**`, (r) => r.fulfill(json(body)));
    }
    const bad: string[] = [];
    for (const w of [1440, 1024]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const route of routesFor("admin")) {
        const today = route === "/" ? page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/me/today" && r.request().method() === "GET") : null;
        await page.goto(route);
        await page.locator("main").first().waitFor();
        if (route === "/observability") {
          const main = page.getByRole("main");
          await expect(main.locator("[data-part=obs-today]").getByText("481", { exact: true })).toBeVisible();
          await expect(main.getByRole("table", { name: "Quyết định nhanh theo cổng" }).getByRole("row").filter({ hasText: "Bật ở 1/2 lớp" })).toContainText("17");
          await expect(main.getByRole("table", { name: "Yêu cầu gửi tới model, mới nhất trước" })).toContainText("fixture-model");
        }
        let emptyToday = false;
        if (today) {
          const response = await today;
          if (response.status() === 200) {
            const body = await response.json();
            if (body.count === 0 && Array.isArray(body.actions) && body.actions.length === 0) {
              const heading = page.getByRole("main").getByRole("heading", { level: 1 });
              await expect(heading).toHaveText("Không có việc cần xử lý hôm nay");
              emptyToday = true;
            }
          }
        }
        await page.waitForTimeout(250);
        const v = await violations(page);
        const wrongPanels = emptyToday ? v.panels !== 0 : v.panels < 1 && !(await regionFault(page));
        if (wrongPanels || v.nest || v.title || v.wall || v.strongOver || v.sw > v.vw) bad.push(`admin ${route}@${w}: ${JSON.stringify({ ...v, left: undefined, right: undefined })}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

// ───────── US-UI-07 AC8 — đỏ chỉ là tín hiệu ─────────
test.describe("red area", () => {
  test("13 màn chính ở 1440 px: diện tích đỏ (ΔE2000 ≤ 10 so với --ep-red, không tính --ep-red-soft) < 8 % toàn ảnh; WALL = 0", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "đo một lần");
    test.setTimeout(240_000);
    const rows: string[] = [];
    const bad: string[] = [];
    for (const sc of SCREENS) {
      await openScreen(page, context, sc, 1440);
      const pct = await redAreaPct(page);
      const v = await violations(page);
      rows.push(`| ${sc.name} | ${pct.toFixed(2)} % | ${v.panels} | ${v.wall} |`);
      if (pct >= 8 || v.wall) bad.push(`${sc.name}: đỏ ${pct.toFixed(2)} %, WALL ${v.wall}`);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await context.unrouteAll({ behavior: "ignoreErrors" });
    }
    const table = ["| Màn | Diện tích đỏ | Panel | WALL |", "|---|---|---|---|", ...rows].join("\n");
    await info.attach("red-area.md", { body: table, contentType: "text/markdown" });
    console.log(table);
    expect(bad).toEqual([]);
  });
});

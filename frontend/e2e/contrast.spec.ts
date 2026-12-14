import { expect, test } from "@playwright/test";
import { COLOR_TOOLS } from "./support/colors";
import { settleGoto } from "./support/hydrate";
import { BASE_URL } from "./support/env";
import { asDemo } from "./support/session";

// US-UI-02 AC6 — tương phản chữ × nền của "panel có kỷ luật" (D59). Mọi ô chữ ≥ 4,5 : 1; amber (viền / chấm / biểu tượng, không phải chữ) ≥ 3 : 1 trên panel.
// Tính từ màu đã giải ở /dev/ui (bản build có /dev/*). Bảng số in ra bằng test.info().attach để dán vào handoff.
test.beforeEach(({ page }) => settleGoto(page));

const TEXTS = ["--ep-ink", "--ep-ink-2", "--ep-ink-3", "--ep-red", "--ep-green", "--ep-blue", "--ep-amber-text"];
const GROUNDS = ["--ep-canvas", "--ep-surface", "--ep-surface-strong", "--ep-surface-subtle", "--ep-red-soft"]; // sidebar / thanh trên = --ep-surface

test("ma trận chữ × nền ≥ 4,5 : 1; amber ≥ 3 : 1 trên panel", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo token một lần");
  await page.goto("/dev/ui");
  const m = (await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const out = { pairs: [], amber: 0 };
    for (const g of ${JSON.stringify(GROUNDS)}) for (const x of ${JSON.stringify(TEXTS)}) out.pairs.push({ text: x, ground: g, ratio: t.ratio(t.token(x), t.token(g)) });
    out.amber = t.ratio(t.token("--ep-amber"), t.token("--ep-surface")); t.done(); return out; })()`)) as { pairs: Array<{ text: string; ground: string; ratio: number }>; amber: number };
  const table = ["| Chữ \\ Nền | " + GROUNDS.join(" | ") + " |", "|---|" + GROUNDS.map(() => "---|").join("")]
    .concat(TEXTS.map((x) => `| ${x} | ` + GROUNDS.map((g) => m.pairs.find((p) => p.text === x && p.ground === g)!.ratio.toFixed(2)).join(" | ") + " |"))
    .concat([`| amber trên --ep-surface | ${m.amber.toFixed(2)} |`]);
  await info.attach("contrast-table.md", { body: table.join("\n"), contentType: "text/markdown" });
  console.log(table.join("\n"));
  expect(m.pairs.filter((p) => p.ratio < 4.5), "ô chữ dưới 4,5 : 1").toEqual([]);
  expect(m.amber, "amber ≥ 3 : 1 trên panel").toBeGreaterThanOrEqual(3);
});

test("nút chính ≥ 4,5 : 1; viền điều khiển ≥ 3 : 1 trên ba nền", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo token một lần");
  await page.goto("/dev/ui");
  const ratios = await page.evaluate(`(() => {
    const t = ${COLOR_TOOLS};
    const primary = t.ratio(t.token("--ep-on-primary"), t.token("--ep-primary"));
    const control = ["--ep-surface", "--ep-surface-subtle", "--ep-surface-strong"]
      .map((g) => t.ratio(t.token("--ep-control-border"), t.token(g)));
    t.done(); return { primary, control };
  })()`) as { primary: number; control: number[] };
  expect(ratios.primary).toBeGreaterThanOrEqual(4.5);
  expect(Math.min(...ratios.control)).toBeGreaterThanOrEqual(3);
});

test("viền ô trống chưa focus ở 375 đạt 3:1 so với nền kề", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dev/ui");
  const sel = '[data-name="Field"] [data-state=empty] :is(input, select, textarea)';
  await expect(page.locator(sel)).toHaveCount(3);
  const ratios = await page.evaluate(`(() => {
    const t = ${COLOR_TOOLS};
    const result = [...document.querySelectorAll(${JSON.stringify(sel)})].map(el => {
      if (el.value || el.matches(':focus')) throw Error('Cần ô trống chưa focus');
      let ground = el.parentElement;
      while (ground && getComputedStyle(ground).backgroundColor === 'rgba(0, 0, 0, 0)') ground = ground.parentElement;
      if (parseFloat(getComputedStyle(el).borderTopWidth) < 1) throw Error('Viền phải hiện khi chưa focus');
      const border = getComputedStyle(el).borderTopColor;
      const background = ground ? getComputedStyle(ground).backgroundColor : 'white';
      return t.ratio(t.rgb(border), t.rgb(background));
    });
    t.done(); return result;
  })()`) as number[];
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(3);
});

// P-107-8: vàng ĐHBK chỉ làm nền / chấm / vạch — chữ `--ep-ink` trên vàng đạt AAA; vàng đứng một mình trên trắng KHÔNG đạt (nên cấm chữ vàng, ui-antipatterns 31).
test("vàng: chữ ink trên vàng / vàng nhạt ≥ 4,5 : 1; chấm vàng có viền amber ≥ 3 : 1 trên trắng", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "đo token một lần");
  await page.goto("/dev/ui");
  const m = (await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const out = { onYellow: t.ratio(t.token("--ep-ink"), t.token("--ep-yellow")), onSoft: t.ratio(t.token("--ep-ink"), t.token("--ep-yellow-soft")), amberRim: t.ratio(t.token("--ep-amber"), t.token("--ep-surface")), yellowAlone: t.ratio(t.token("--ep-yellow"), t.token("--ep-surface")) }; t.done(); return out; })()`)) as { onYellow: number; onSoft: number; amberRim: number; yellowAlone: number };
  expect(m.onYellow).toBeGreaterThanOrEqual(4.5);
  expect(m.onSoft).toBeGreaterThanOrEqual(4.5);
  expect(m.amberRim).toBeGreaterThanOrEqual(3);
  expect(m.yellowAlone, "vàng một mình không đạt 3 : 1: chỉ được dùng kèm viền amber hoặc làm nền cho chữ ink").toBeLessThan(3);
});

// US-UI-03 AC2 — chữ trong sidebar / thanh trên (nền --ep-surface): nhãn nhóm (--ep-ink-3), mục nav (--ep-ink-2), mục đang chọn (--ep-ink) trên nền surface-subtle.
test("sidebar: chữ nav và nhãn nhóm ≥ 4,5 : 1 trên nền của chính chúng", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  const { asDemo } = await import("./support/session");
  await asDemo(context, "teacher");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("[data-part=sidebar] nav").waitFor();
  const rows = (await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const out = [];
    const side = getComputedStyle(document.querySelector("[data-part=sidebar]")).backgroundColor;
    const pick = (el, ground, name) => { const g = getComputedStyle(el).backgroundColor; out.push({ name, ratio: t.ratio(t.rgb(getComputedStyle(el).color), t.rgb(g === "rgba(0, 0, 0, 0)" ? ground : g)) }); };
    const nav = document.querySelector("[data-part=sidebar] nav");
    pick(nav.querySelector("[class*=groupLabel]"), side, "nhãn nhóm");
    pick(nav.querySelector("a:not([aria-current])"), side, "mục nav");
    pick(nav.querySelector("a[aria-current=page]"), side, "mục đang chọn");
    t.done(); return out; })()`)) as Array<{ name: string; ratio: number }>;
  console.log(rows.map((r) => `${r.name}: ${r.ratio.toFixed(2)}`).join(" · "));
  for (const r of rows) expect(r.ratio, r.name).toBeGreaterThanOrEqual(4.5);
});

// US-UI-06 AC5 — chữ của `StatusText` ≥ 4,5 : 1 trên nền panel THẬT của bảng Admin có dữ liệu.
test("status text trên panel: ≥ 4,5 : 1 ở /admin/users (chờ nhận lời mời, đã khoá)", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await asDemo(context, "admin");
  await page.route(/\/api\/v1\/admin\/users(?:\?|$)/, (r) => r.fulfill({
    json: {
      items: [
        { id: "u1", email: "ha.lt@edupilot.test", full_name: "Lê Thu Hà", role: "TEACHER", status: "ACTIVE", last_login_at: "2026-10-09T02:00:00Z", version: 1 },
        { id: "u2", email: "bao.pq@edupilot.test", full_name: "Phạm Quốc Bảo", role: "TA", status: "INVITED", last_login_at: null, version: 1 },
        { id: "u3", email: "kh@edupilot.test", full_name: "Người bị khoá", role: "STUDENT", status: "DISABLED", last_login_at: "2026-09-01T02:00:00Z", version: 2 },
        { id: "u4", email: "kh.2@edupilot.test", full_name: "Người bị khoá thứ hai", role: "TEACHER", status: "DISABLED", last_login_at: null, version: 1 },
      ],
      next_cursor: null,
    },
    headers: {
      "Access-Control-Allow-Origin": BASE_URL,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET",
    },
  }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/users");
  await page.locator("main [data-ep-panel] table").first().waitFor();
  const rows = (await page.evaluate(`(() => { const t = ${COLOR_TOOLS}; const out = [];
    const ground = t.rgb(getComputedStyle(document.querySelector("main [data-ep-panel]")).backgroundColor);
    for (const el of document.querySelectorAll("main [data-ep-panel] table [class*=status]:not([class*=statusDot])")) out.push({ text: el.textContent.trim(), ratio: t.ratio(t.rgb(getComputedStyle(el).color), ground) });
    t.done(); return out; })()`)) as Array<{ text: string; ratio: number }>;
  console.log(rows.map((r) => `${r.text}: ${r.ratio.toFixed(2)}`).join(" · "));
  expect(rows.length, "có chữ trạng thái để đo").toBeGreaterThanOrEqual(3);
  expect(rows.map((r) => r.text)).toEqual(expect.arrayContaining(["Đã khoá", "Chờ nhận lời mời"]));
  await expect(page.locator("table").getByText("Đang dùng", { exact: true })).toHaveCount(0);
  for (const r of rows) expect(r.ratio, r.text).toBeGreaterThanOrEqual(4.5);
});

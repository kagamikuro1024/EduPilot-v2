/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from "@playwright/test";
import { qcDocMenu, qcDocMenuWrite, qcOwnedDocument } from "./support/qc-doc-menu";

test.skip(!process.env.QC_REAL, "cần stack thật ep-qc: chạy bằng `QC_REAL=1 playwright test -c playwright.qc-real.config.ts`");
const PW = process.env.QC_PW ?? "Edupilot#Seed-2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(PW);
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.locator("[data-part=topbar]").waitFor();
}
const api = (page: Page, path: string) =>
  page.evaluate(async (p) => {
    const a = await (await fetch("/api/v1/auth/refresh", { method: "POST", credentials: "include" })).json();
    const r = await fetch(`/api/v1${p}`, { headers: { authorization: `Bearer ${a.access_token}` } });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, path);
const cid = async (page: Page, code: string) => (await api(page, "/me/courses")).body.items.find((i: any) => i.course.class_code === code).course.id as string;

test("TC-UX18 Tài liệu lớp 761987 (tài liệu của chính lớp): menu, lỗi + Thử lại, 5 lần", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop");
  test.setTimeout(240000);
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await login(page, "teacher@edupilot.local");
  const c = await cid(page, "761987");
  await page.evaluate((id) => localStorage.setItem("ep:ui:course", id), c);
  await page.goto("/documents");
  await page.waitForTimeout(5000);
  const rows = await page.locator("main tbody tr").evaluateAll((trs) => trs.map((tr) => { const tds = [...tr.querySelectorAll("td")]; return { title: (tds[0] as HTMLElement).innerText.replace(/\n/g, " | "), type: (tds[1] as HTMLElement).innerText.trim(), sw: (tds[1] as HTMLElement).scrollWidth + "/" + (tds[1] as HTMLElement).clientWidth }; }));
  console.log("INFO UX18 761987 hàng:", JSON.stringify(rows));
  const docs = await api(page, `/courses/${c}/documents?limit=50`);
  expect(docs.status).toBe(200);
  const own = qcOwnedDocument(docs.body.items);
  await expect(qcDocMenu(page, own.id)).toBeVisible();
  await page.screenshot({ path: "../docs/sprints/9.1/qc/shots/wave-5/documents-761987-1440.png" });
  await qcDocMenuWrite(page, c, own);
  await ctx.close();
  // 375
  const c3 = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p3 = await c3.newPage();
  await login(p3, "teacher@edupilot.local");
  await p3.evaluate((id) => localStorage.setItem("ep:ui:course", id), c);
  await p3.goto("/documents");
  await expect(qcDocMenu(p3, own.id)).toBeVisible();
  expect(await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await p3.screenshot({ path: "../docs/sprints/9.1/qc/shots/wave-5/documents-761987-375.png", fullPage: true });
  await c3.close();
});

test("TC-UX19-7 bảng bộ lọc 375: trượt từ đáy", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop");
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await login(page, "sv.kha@edupilot.local");
  await page.goto("/threads"); await page.waitForTimeout(4500);
  await page.getByRole("button", { name: /^Bộ lọc/ }).first().tap();
  await page.waitForTimeout(900);
  const box = await page.evaluate(() => { const d = document.querySelector("dialog[open], [role=dialog]") as HTMLElement; const out: unknown[] = []; let e: HTMLElement | null = d; for (let i = 0; i < 3 && e; i++) { const r = e.getBoundingClientRect(); out.push({ tag: e.tagName, cls: e.className.toString().slice(0, 30), y: Math.round(r.y), b: Math.round(r.bottom), h: Math.round(r.height), radius: getComputedStyle(e).borderTopLeftRadius }); e = e.firstElementChild as HTMLElement | null; } return out; });
  console.log("INFO UX19-7 khung:", JSON.stringify(box));
  await page.screenshot({ path: "../docs/sprints/9.1/qc/shots/wave-5/threads-sheet-375.png" });
  await ctx.close();
});

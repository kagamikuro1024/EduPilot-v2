import { expect, test } from "@playwright/test";
import { needReal, noOverflow, shot, sql, uiLogin } from "./qc-real-lib";

// QC sprint 11 — P-11-14: /assignments (STUDENT) trên ep-qc thật.
needReal();

test("@real ASG-1 SV: nhóm, liên kết theo ID, CTA toàn trang, khớp DB, nav (TC-A1…A3; P-11-326/342)", async ({ page }) => {
  await uiLogin(page, "sv.kha");
  const now = new Date();
  await page.clock.setFixedTime(now);
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { name: "Bài tập", level: 1 })).toBeVisible();
  await expect(page.getByText("Cần nộp", { exact: true })).toBeVisible();
  const nav = (await page.locator("[data-part=sidebar]").innerText()).split("\n").map((s) => s.trim()).filter(Boolean);
  const i = nav.indexOf("Bài tập");
  expect(nav[i - 1], "«Bài tập» sau «Hỏi đáp công khai»").toBe("Hỏi đáp công khai");
  expect(nav[i + 1], "«Bài tập» trước «Luyện đề»").toBe("Luyện đề");
  const main = page.getByRole("main");
  const rows = main.locator('[data-part="assignment-row"]');
  const db = sql(`
    select a.id, a.course_id, a.title,
           (c.status = 'ACTIVE' and date_trunc('milliseconds', a.due_at) >= '${now.toISOString()}'::timestamptz
            and not exists (
              select 1 from submissions s join users u on u.id = s.student_id
              where s.course_id = a.course_id and s.assignment_id = a.id
                and s.match_status = 'MATCHED' and u.email = 'sv.kha@edupilot.local'
            )) as eligible
    from assignments a join courses c on c.id = a.course_id
    where c.class_code = '761987' and a.published_at is not null
    order by date_trunc('milliseconds', a.due_at), a.created_at desc, a.id desc
  `);
  await expect(rows.first()).toBeVisible();
  const more = main.getByRole("button", { name: "Tải thêm", exact: true });
  while (await more.isVisible()) {
    const loaded = await rows.count();
    expect(loaded, "không còn trang nếu đã mở đủ số hàng trong DB").toBeLessThan(db.length);
    await more.click();
    await expect.poll(() => rows.count(), { message: "mỗi lần tải thêm phải mở thêm hàng" }).toBeGreaterThan(loaded);
  }
  await shot(page, "asg-1440");
  const detail = 'a[href^="/assignments/"]:not([data-variant="primary"])';
  const hrefOf = (id: string, courseId: string) => `/assignments/${id}?course=${courseId}`;
  const rowFor = (href: string) => rows.filter({ has: page.locator(`${detail}[href="${href}"]`) });
  await expect.soft(rows, "số hàng khớp bài tập đã công bố của lớp").toHaveCount(db.length);
  for (const [id, courseId, title] of db) {
    const row = rowFor(hrefOf(id, courseId));
    await expect.soft(row, `đúng một hàng cho bài ${id}`).toHaveCount(1);
    const link = row.locator(detail);
    await expect.soft(link, `đúng một liên kết chi tiết cho bài ${id}`).toHaveCount(1);
    await expect.soft(link, `tên bài ${id}`).toHaveAccessibleName(title);
  }
  const first = db.find(([, , , eligible]) => eligible === "t");
  const submit = main.getByRole("link", { name: "Nộp bài", exact: true });
  const primary = main.locator('[data-variant="primary"]')
    .or(submit).or(main.getByRole("button", { name: "Nộp bài", exact: true }));
  await expect(primary, "toàn trang chỉ có CTA của bài hợp lệ gần hạn nhất").toHaveCount(first ? 1 : 0);
  if (first) {
    const [id, courseId] = first;
    const href = hrefOf(id, courseId);
    const cta = rowFor(href).getByRole("link", { name: "Nộp bài", exact: true });
    await expect.soft(cta).toHaveAttribute("href", href);
    await expect.soft(cta).toHaveAttribute("data-variant", "primary");
  }
});

test("@real ASG-2 Staff / SV ngoài lớp bị chặn, không gọi API; 375 px (TC-A4…A6)", async ({ page, browser }) => {
  for (const u of ["teacher", "ta"]) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, baseURL: process.env.QC_BASE ?? "https://localhost:943" });
    const p = await ctx.newPage();
    const calls: string[] = [];
    await uiLogin(p, u);
    p.on("request", (r) => { if (/\/api\/v1\/.*assignments/.test(r.url()) && !/\/assignments\/[0-9a-f-]{36}\//.test(r.url())) calls.push(r.url()); });
    await p.goto("/assignments");
    await expect(p.getByText("Bạn không có quyền xem màn này")).toBeVisible();
    expect(calls, `${u}: không gọi API danh sách bài tập SV`).toEqual([]);
    await ctx.close();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await uiLogin(page, "sv.kha");
  await page.goto("/assignments");
  await expect(page.getByText("Cần nộp", { exact: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, "asg-375");
  const small = await page.locator("main a[href], main button").evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44; }).map((e) => `${(e.textContent ?? "").trim().slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`));
  expect.soft(small, "vùng chạm ≥ 44 px").toEqual([]);
});

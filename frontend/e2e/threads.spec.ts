import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { asDemo } from "./support/session";
import { COURSE, PID, TID, aiPost, err, json, precheckOk, row, threadApi, view } from "./support/thread-fixtures";

// US-P3-06: /threads THẬT (gateway giả theo hợp đồng thật, support/thread-fixtures.ts).
const T = `/courses/${COURSE}/threads`;
const list = (items: unknown[] = [row()]) => json({ items, next_cursor: null });

async function openList(page: Page, context: BrowserContext, h: Parameters<typeof threadApi>[1] = {}, role: "student" | "teacher" | "ta" = "student") {
  await asDemo(context, role, role === "student" ? { person: "sv-2" } : {});
  const calls = await threadApi(page, { [`GET ${T}`]: list(), [`POST ${T}/precheck`]: json(precheckOk), ...h });
  await page.goto("/threads");
  await page.locator("[data-part=thread-list], [data-ep-panel]").first().waitFor();
  return calls;
}
const ask = (page: Page) => page.getByRole("button", { name: "Đặt câu hỏi" }).first();
const fillForm = async (page: Page, title: string, body: string) => {
  await ask(page).click();
  await page.getByLabel(/Tiêu đề/).fill(title);
  await page.getByLabel(/Nội dung/).fill(body);
};

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "ca 375 riêng");
});

test("Toán AI: bài đầu, @AI và câu hay nhất, không đổi bài người @375", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await asDemo(context, "student", { person: "sv-2" });
  const citations = [1, 2, 3, 4, 7].map((n, i) => ({
    ...aiPost().citations[0], n, page_no: [3, 8, 7, 9, 10][i], title: "Forecasting (QMB ch. 6b)", snippet: "Linear trend projection.",
  }));
  const answer = aiPost({ id: "reply", body: String.raw`Dự báo \(T_t=b_0+b_1t\)[1][2][3][4][7]`, citations, verification_state: "VERIFIED", root_id: "ask", reply_to: { id: "ask", kind: "HUMAN" }, is_best: true });
  const human = { id: "ask", kind: "HUMAN", author: { full_name: "Sinh viên", role: "STUDENT", is_me: true }, body: "Ví dụ $x$?", version: 1, created_at: answer.created_at, citations: [], replies: [answer], reply_total: 1 };
  await threadApi(page, {
    [`GET ${T}/${TID}`]: json({ ...view([aiPost({ body: "$$\na_1\n- b_2\n$$[7]", citations: [citations[4]] }), human], { best_post_id: answer.id }), best_answer: answer }),
    [`GET ${T}/${TID}/similar`]: json({ items: [] }),
  });
  await page.goto(`/threads/${TID}`);
  const posts = page.locator("[data-part=thread-posts]");
  await expect(posts.locator(".katex-display math annotation")).toHaveText("a_1 - b_2");
  await expect(posts.getByText("Ví dụ $x$?")).toBeVisible();
  for (const area of [posts, page.locator("[data-part=best-answer]")]) {
    await expect(area.locator("math annotation").last()).toHaveText("T_t=b_0+b_1t");
    const list = area.getByRole("region", { name: "Nguồn tham khảo (5)" });
    await expect(list.getByRole("button")).toHaveText(citations.map((c) => `[${c.n}]${c.title}tr. ${c.page_no}`));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("layout: danh sách là một nguồn cấp, nhãn trạng thái, hành động chính duy nhất Đăng", async ({ page, context }) => {
  await openList(page, context, { [`GET ${T}`]: list([row(), row({ id: "x2", title: "Giao thức TCP", answer_state: "VERIFIED" }), row({ id: "x3", title: "Hỏi thêm", answer_state: null })]) });
  const rows = page.locator("[data-part=thread-list]");
  await expect(rows.getByText("Chờ giảng viên xác nhận").first()).toBeVisible();
  await expect(rows.getByText("Đã được giảng viên xác nhận")).toBeVisible();
  await ask(page).click();
  await expect(page.locator("main [data-variant=primary]:visible")).toHaveCount(1);
  await expect(page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" })).toBeVisible();
});

test("US-UX91-19 đoạn trích sạch: bỏ ký tự đầu dòng, gộp dòng, ≤ 140 ký tự; rỗng thì không dòng trống", async ({ page, context }) => {
  const long = "Câu hỏi rất dài ".repeat(30);
  await openList(page, context, { [`GET ${T}`]: list([
    row({ id: "e1", title: "T1", preview: "- - Individual uses email to log in" }),
    row({ id: "e2", title: "T2", preview: "· Phisher\n* gửi thư giả\n> mạo danh" }),
    row({ id: "e3", title: "T3", preview: long }),
    row({ id: "e4", title: "T4", preview: "- -" }),
  ]) });
  const previews = page.locator("[data-part=thread-list] p");
  await expect(previews).toHaveCount(3); // T4 chỉ có ký tự markdown: không dòng trống
  const texts = await previews.allInnerTexts();
  expect(texts[0]).toBe("Individual uses email to log in");
  expect(texts[1]).toBe("Phisher gửi thư giả mạo danh");
  expect(texts[2].length).toBeLessThanOrEqual(140);
  expect(texts[2].endsWith("…")).toBe(true);
});

// M16 (techlead-ui 2026-11-25): dấu ghim là biểu tượng phụ (--ep-ink-3, không đỏ: đỏ không mang nghĩa nào ở đây) và đứng CÙNG dòng đầu của tiêu đề.
test("M16 @375: dấu ghim không đỏ, cùng dòng với tiêu đề", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page, context, { [`GET ${T}`]: json({ items: [row({ id: "n1", title: "Bài thường" })], pinned: [row({ id: "g1", title: "Quy định chung của lớp học phần năm học 2026 cần đọc trước", pinned: true })], next_cursor: null }) });
  const pinned = page.locator("[data-part=pinned-row]");
  const pin = pinned.locator("svg[aria-label=\"Đã ghim\"]");
  await expect(pin).toBeVisible();
  const color = await pin.evaluate((e) => getComputedStyle(e).color);
  const red = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--ep-red)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  expect(color).not.toBe(red);
  const title = (await pinned.locator("a > span").first().boundingBox())!;
  const box = (await pin.boundingBox())!;
  expect(box.y - title.y).toBeLessThan(10); // cùng dòng đầu, không hàng riêng
  expect(box.x - title.x).toBeLessThan(4); // đầu dòng
  const line = await pinned.locator("a > span").first().evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) || 24);
  expect(title.height).toBeLessThan(line * 4 + 8);
});

test("US-UX91-19 nhãn lặp: trạng thái đa số (≥ 80 %) nêu một lần ở đầu danh sách, chỉ hàng khác trạng thái mang nhãn", async ({ page, context }) => {
  const pending = Array.from({ length: 5 }, (_, i) => row({ id: `p${i}`, title: `Chờ ${i}` }));
  await openList(page, context, { [`GET ${T}`]: list([...pending, row({ id: "v1", title: "Đã xong", answer_state: "VERIFIED" })]) });
  const rows = page.locator("[data-part=thread-list]");
  await expect(page.getByText("5 câu chờ giảng viên xác nhận")).toHaveCount(1);
  await expect(rows.getByText("Chờ giảng viên xác nhận")).toHaveCount(0);
  await expect(rows.getByText("Đã được giảng viên xác nhận")).toHaveCount(1);
});

for (const [role, pendingLabel] of [["student", "Chờ giảng viên xác nhận"], ["teacher", "Chờ xác nhận"], ["ta", "Chờ xác nhận"]] as const) {
  test(`U04-01 ${role} @390: tính cả bài ghim, đổi sau tải thêm và lọc, thẻ ngoài gợi ý vẫn gửi`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 570 });
    const pinned = row({ id: "pin", pinned: true, title: "Nội quy", tags: ["tcp", "udp"] });
    const pending = (n: number) => Array.from({ length: n }, (_, i) => row({ id: `p${i}`, title: `Câu hỏi ${i}`, tags: ["tcp", "arp"] }));
    const verified = (i: number) => row({ id: `v${i}`, title: `Đã xác nhận ${i}`, answer_state: "VERIFIED" });
    const cursors: string[] = [];
    let fail = true;
    await openList(page, context, { [`GET ${T}`]: (r) => {
      const q = new URL(r.request().url()).searchParams;
      if (q.get("cursor")) {
        cursors.push(q.get("cursor")!);
        return r.fulfill(fail ? err(503, "INTERNAL") : list([{ ...verified(2), tags: ["tls"] }]));
      }
      if (q.get("tag") === "ngoài danh sách") return r.fulfill(list([pinned]));
      if (q.get("tag") === "tls") return r.fulfill(list([{ ...verified(2), tags: ["tls"] }]));
      if (q.get("tag")) return r.fulfill(list([]));
      if (q.get("state") === "pending") return r.fulfill(json({ pinned: [pinned], items: [...pending(2), verified(1), verified(2)], next_cursor: null }));
      return r.fulfill(json({ pinned: [pinned], items: [...pending(3), verified(1)], next_cursor: "c2" }));
    } }, role);
    const rows = page.locator("[data-part=thread-list]");
    const count = (n: number) => page.getByText(`${n} câu ${pendingLabel.toLowerCase()}`, { exact: true });
    const labels = () => rows.getByText(pendingLabel, { exact: true });
    await expect(count(4)).toBeVisible();
    await expect(rows.locator("li")).toHaveCount(5);
    await expect(labels()).toHaveCount(0);
    const filters = page.getByRole("button", { name: /^Bộ lọc/ });
    const drawer = page.getByRole("dialog", { name: "Bộ lọc" });
    const done = drawer.getByRole("button", { name: "Xong", exact: true });
    await filters.click();
    await expect(drawer.getByRole("option", { name: pendingLabel, exact: true })).toHaveCount(1);
    await done.click();
    await expect(rows.locator("li").last()).not.toBeInViewport();
    await rows.locator("li").last().scrollIntoViewIfNeeded();
    await expect(count(4)).toHaveCount(1);
    await expect(labels()).toHaveCount(0);
    const more = page.getByRole("button", { name: "Tải thêm", exact: true });
    await expect(more).toHaveCount(1);
    await more.click();
    await expect(page.getByText("Chưa tải được", { exact: true })).toBeVisible();
    await expect(rows.locator("li")).toHaveCount(5);
    await expect(count(4)).toBeVisible();
    expect(cursors).toEqual(["c2", "c2", "c2"]); // apiClient tự thử lại GET 503 hai lần.
    fail = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(rows.locator("li")).toHaveCount(6);
    await expect(count(4)).toHaveCount(0);
    await expect(labels()).toHaveCount(4);
    await expect(rows.locator("[data-part=pinned-row]")).toContainText(pendingLabel);
    expect(cursors).toEqual(["c2", "c2", "c2", "c2"]);

    await filters.click();
    const topic = drawer.getByLabel("Chủ đề");
    await expect(topic).toHaveAttribute("placeholder", "Ví dụ: tcp");
    const options = () => topic.evaluate((el: HTMLInputElement) => Array.from(el.list!.options).map((o) => o.value));
    await topic.fill("t");
    expect(await options()).toEqual(["arp", "quy-che", "tcp", "tls", "udp"]);
    await expect(rows.locator("li")).toHaveCount(6);
    await topic.fill("tls"); // giá trị do datalist chọn: áp ngay, không cần Enter/Xong.
    await expect(page).toHaveURL((url) => url.searchParams.get("tag") === "tls");
    await done.click();
    await expect(rows.getByRole("link", { name: /Đã xác nhận 2/ })).toBeVisible();
    await filters.click();
    await topic.fill("");
    await drawer.getByLabel("Trạng thái").selectOption("pending");
    await done.click();
    await expect(rows.locator("li")).toHaveCount(5);
    await expect(labels()).toHaveCount(3);
    await expect(rows.locator("[data-part=pinned-row]")).toContainText(pendingLabel);
    await filters.click();
    await topic.fill("t");
    expect(await options()).toEqual(["arp", "quy-che", "tcp", "udp"]);
    await done.click();
    await expect(page.getByText("Không có câu hỏi nào khớp")).toBeVisible();
    await expect(page.getByText(/câu chờ/)).toHaveCount(0);
    await filters.click();
    await topic.fill("ngoài danh sách");
    await done.click();
    await expect(count(1)).toBeVisible();
    await expect(rows.locator("li")).toHaveCount(1);
    await expect(labels()).toHaveCount(0);
    await fillForm(page, "Câu hỏi mới", "Nội dung mẫu");
    await expect(page.getByLabel("Thẻ")).toHaveAttribute("placeholder", "Ví dụ: tcp, mã hoá");
  });
}

test("S04-7: giữ nháp khi đổi lọc, Enter giữa composition không áp thẻ, Back giữ thẻ đã áp", async ({ page, context }) => {
  await openList(page, context, {
    [`GET ${T}`]: (r) => {
      const tag = new URL(r.request().url()).searchParams.get("tag");
      return r.fulfill(list([row({ title: tag === "mã hoá" ? "Câu có thẻ mã hoá" : "Câu chưa lọc", tags: ["tcp"] })]));
    },
    [`GET ${T}/${TID}`]: json(view()),
    [`GET ${T}/${TID}/similar`]: list([]),
  });
  const topic = page.getByLabel("Chủ đề");
  await topic.fill("mã");
  await topic.press("Tab");
  await page.getByLabel("Tuần").selectOption("3");
  await expect(topic).toHaveValue("mã");
  await topic.dispatchEvent("compositionstart");
  await topic.fill("tcp");
  await topic.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("tag") === "mã");
  await topic.fill("mã hoá");
  await topic.dispatchEvent("compositionend");
  await topic.press("Enter");
  const result = page.getByRole("link", { name: /Câu có thẻ mã hoá/ });
  await result.click();
  await expect(page).toHaveURL(`/threads/${TID}`);
  await page.goBack();
  await expect(topic).toHaveValue("mã hoá");
  await expect(result).toBeVisible();

  await topic.fill("");
  await topic.press("Enter");
  await expect(page).toHaveURL((url) => !url.searchParams.has("tag"));
  await expect(page.getByRole("link", { name: /Câu chưa lọc/ })).toBeVisible();
  await topic.fill("mã hoá");
  await topic.press("Tab");
  await expect(result).toBeVisible();
  await topic.fill("");
  await topic.press("Tab");
  await expect(page).toHaveURL((url) => !url.searchParams.has("tag"));
  await expect(page.getByRole("link", { name: /Câu chưa lọc/ })).toBeVisible();
});

test("S04-6: trích đoạn 500 ký tự ở 390 không vượt 148 px, bấm vùng meta mở câu hỏi", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const title = "Cách dùng chứng chỉ số";
  await openList(page, context, {
    [`GET ${T}`]: list([row({ title, preview: "g".repeat(500) })]),
    [`GET ${T}/${TID}`]: json(view([], { title })),
    [`GET ${T}/${TID}/similar`]: list([]),
  });
  const item = page.locator("[data-part=thread-list] li");
  await expect(item.getByRole("link")).toHaveCount(1);
  expect((await item.boundingBox())!.height).toBeLessThanOrEqual(148);
  const meta = await item.getByText("Tuần 3", { exact: true }).boundingBox();
  await page.mouse.click(meta!.x + 3, meta!.y + 3);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("US-UX91-19 di động: Bộ lọc là nút có biểu tượng + số bộ lọc đang bật, mở bảng trượt từ đáy", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page, context);
  const btn = page.getByRole("button", { name: /^Bộ lọc/ });
  await expect(btn.locator("svg")).toHaveCount(1);
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await btn.click();
  const dlg = page.getByRole("dialog", { name: "Bộ lọc" });
  await dlg.getByLabel("Tìm theo tiêu đề").fill("quy chế");
  await dlg.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByRole("button", { name: "Bộ lọc · 1" })).toBeVisible();
});
test("S04-7 @375: Xong áp thẻ tự nhập và mở lại vẫn thấy giá trị", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page, context, { [`GET ${T}`]: (r) => {
    const tag = new URL(r.request().url()).searchParams.get("tag");
    return r.fulfill(list([row({ title: tag === "mã hoá" ? "Câu về mã hoá" : "Nội quy", tags: ["tcp"] })]));
  } });
  await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Bộ lọc" });
  await dlg.getByLabel("Chủ đề").fill("mã hoá");
  await dlg.getByRole("button", { name: "Xong", exact: true }).click();
  const filter = page.getByRole("button", { name: "Bộ lọc · 1" });
  await expect(page.getByRole("link", { name: /Câu về mã hoá/ })).toBeVisible();
  await filter.click();
  await expect(dlg.getByLabel("Chủ đề")).toHaveValue("mã hoá");
});

test("S04-7 @375: Xong, Đóng, Esc khi đang gõ áp thẻ và nhả cờ bộ gõ", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page, context, { [`GET ${T}`]: (r) => {
    const tag = new URL(r.request().url()).searchParams.get("tag");
    return r.fulfill(list([row({ title: tag ? `Câu về ${tag}` : "Nội quy", tags: ["tcp"] })]));
  } });
  const filters = page.getByRole("button", { name: /^Bộ lọc/ });
  const drawer = page.getByRole("dialog", { name: "Bộ lọc" });
  const topic = drawer.getByLabel("Chủ đề");
  for (const [close, tag] of [["Xong", "mã hoá"], ["Đóng", "thẻ có dấu"], ["Escape", "xác thực"]] as const) {
    await filters.click();
    await topic.focus();
    await topic.dispatchEvent("compositionstart");
    await topic.fill(tag);
    await topic.press("Enter");
    await expect(page).toHaveURL((url) => url.searchParams.get("tag") !== tag);
    if (close === "Escape") await topic.press("Escape");
    else await drawer.getByRole("button", { name: close, exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.searchParams.get("tag") === tag);
    await expect(page.locator("[data-part=thread-list]").getByText(`Câu về ${tag}`, { exact: true })).toBeVisible();
  }
  await filters.click();
  await expect(topic).toHaveValue("xác thực");
  await topic.fill("");
  await topic.press("Enter");
  await expect(page).toHaveURL((url) => !url.searchParams.has("tag"));
});

test("empty: câu dạy bước kế + Đặt câu hỏi", async ({ page, context }) => {
  await openList(page, context, { [`GET ${T}`]: list([]) });
  await expect(page.getByText("Chưa có câu hỏi nào")).toBeVisible();
});

// DEF-R3-SMK-03: màn lỗi danh sách hỏi đáp — Sinh viên không thấy Chi tiết kỹ thuật; trợ giảng vẫn thấy.
async function openBroken(page: Page, context: BrowserContext, role: "student" | "ta") {
  await asDemo(context, role, role === "student" ? { person: "sv-2" } : {});
  await threadApi(page, { [`GET ${T}`]: err(500, "INTERNAL") });
  await page.goto("/threads");
  await expect(page.getByRole("button", { name: "Thử lại" }).first()).toBeVisible();
}
test("list error: Sinh viên không thấy Chi tiết kỹ thuật", async ({ page, context }) => {
  await openBroken(page, context, "student");
  await expect(page.getByText("Chi tiết kỹ thuật")).toHaveCount(0);
});

test("list error: trợ giảng thấy Chi tiết kỹ thuật", async ({ page, context }) => {
  await openBroken(page, context, "ta");
  await expect(page.getByText("Chi tiết kỹ thuật")).toBeVisible();
});

test("precheck debounce: gõ liên tục chỉ phát yêu cầu sau khi ngừng ≥ 800 ms; notice while typing hiện một dòng loại", async ({ page, context }) => {
  const calls = await openList(page, context, { [`POST ${T}/precheck`]: json({ allowed: false, reasons: [{ type: "MSSV", count: 1 }, { type: "EMAIL", count: 1 }], redacted_text: "x", redacted_title: "", personal_question: false }) });
  await ask(page).click();
  const body = page.getByLabel(/Nội dung/);
  await body.pressSequentially("MSSV 20229001 mail a@b.vn thi lại", { delay: 60 }); // ≈ 2 s liên tục
  const during = calls.filter((c) => c.path.endsWith("/precheck")).length;
  expect(during).toBeLessThanOrEqual(1);
  await expect(page.getByText("Phát hiện MSSV, Email")).toBeVisible();
  expect(calls.filter((c) => c.path.endsWith("/precheck")).length).toBeLessThanOrEqual(2);
  await expect(page.getByRole("dialog")).toHaveCount(0); // chưa mở hộp thoại
  await body.fill("");
  await expect(page.getByText(/Phát hiện/)).toHaveCount(0);
});

const piiBlocked = err(422, "PII_DETECTED", { reasons: [{ type: "MSSV", count: 1 }], redacted_text: "[đã ẩn]", redacted_title: "", personal_question: false });

test("dialog two paths: chặn 422 → đúng hai nút hành động; ghi pii BLOCKED ở máy chủ, không có thread nào", async ({ page, context }) => {
  await openList(page, context, { [`POST ${T}`]: piiBlocked });
  await fillForm(page, "Hỏi", "MSSV 20229001 được mấy điểm?");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("Chúng tôi tìm thấy: 1 MSSV."); // viết hoa đúng nhãn (QC BUG-3)
  const names = await dlg.getByRole("button").allTextContents();
  expect(names.filter((n) => /Chuyển sang chat riêng|Ẩn thông tin rồi đăng/.test(n))).toHaveLength(2);
  expect(names.map((n) => n.trim()).filter((n) => n && !/Chuyển sang chat riêng|Ẩn thông tin rồi đăng/.test(n))).toEqual([]);
  await page.keyboard.press("Escape"); // đóng chỉ quay lại ô soạn
  await expect(dlg).toHaveCount(0);
  await expect(page.getByLabel(/Nội dung/)).toHaveValue("MSSV 20229001 được mấy điểm?");
});

test("blocked then redact: 422 → Ẩn thông tin rồi đăng → 201, khoá Idempotency-Key MỚI và redact:true", async ({ page, context }) => {
  let n = 0;
  const calls = await openList(page, context, { [`POST ${T}`]: (r) => (++n === 1 ? r.fulfill(piiBlocked) : r.fulfill(json(view([]), 201))) });
  await fillForm(page, "Hỏi", "MSSV 20229001 được mấy điểm?");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ẩn thông tin rồi đăng" }).click();
  await expect(page.locator("[data-part=thread-form]")).toHaveCount(0);
  const posts = calls.filter((c) => c.method === "POST" && c.path === T);
  expect(posts).toHaveLength(2);
  expect(JSON.parse(posts[0].body).redact).toBe(false);
  expect(JSON.parse(posts[1].body).redact).toBe(true);
  expect(posts[1].headers["idempotency-key"]).not.toBe(posts[0].headers["idempotency-key"]);
});

test("switch keeps text: Chuyển sang chat riêng giữ đúng từng byte, mở /chat?session=…", async ({ page, context }) => {
  const body = "Dòng một có MSSV 20229001\n\n  Dòng ba thụt lề\tvà ký tự lạ ☃";
  await context.route("**/api/v1/chat/sessions?**", (r) => r.fulfill(json({ items: [], next_cursor: null })));
  await openList(page, context, {
    [`POST ${T}`]: piiBlocked,
    "POST /chat/sessions/from-draft": json({ session_id: "00000000-0000-7000-8000-0000000000d9", draft: { title: "Hỏi", body } }, 201),
  });
  await page.route("**/api/v1/chat/sessions/00000000-0000-7000-8000-0000000000d9/messages**", (r) => r.fulfill(json({ items: [], next_cursor: null })));
  await fillForm(page, "Hỏi", body);
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Chuyển sang chat riêng" }).click();
  await expect(page).toHaveURL(/\/chat\?session=00000000-0000-7000-8000-0000000000d9/);
  await expect(page.getByRole("textbox", { name: "Câu hỏi của bạn" })).toHaveValue(body);
});

test("SRS wording (DEF-R6-U2): hộp thoại chặn PII đề «Bài viết có thông tin cá nhân»", async ({ page, context }) => {
  await openList(page, context, { [`POST ${T}`]: piiBlocked });
  await fillForm(page, "Hỏi", "Câu hỏi có MSSV 20229001");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  await expect(page.getByRole("dialog", { name: "Bài viết có thông tin cá nhân" })).toBeVisible();
});

test("personal question: Ẩn thông tin rồi đăng bị khoá, còn Chuyển sang chat riêng", async ({ page, context }) => {
  await openList(page, context, { [`POST ${T}`]: err(422, "PII_DETECTED", { reasons: [{ type: "PERSONAL_QUESTION", count: 1 }], redacted_text: "x", redacted_title: "", personal_question: true }) });
  await fillForm(page, "Điểm", "Em được mấy điểm giữa kỳ?");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: "Ẩn thông tin rồi đăng" })).toBeDisabled();
  await expect(dlg.getByRole("button", { name: "Chuyển sang chat riêng" })).toBeEnabled();
  await expect(dlg.getByRole("button", { name: "Ẩn thông tin rồi đăng" })).toHaveAttribute("title", "Nội dung vẫn có thông tin riêng tư. Hãy sửa bài hoặc chuyển sang chat riêng.");
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(page.getByLabel(/Tiêu đề/)).toHaveValue("Điểm");
  await expect(page.getByLabel(/Nội dung/)).toHaveValue("Em được mấy điểm giữa kỳ?");
});

for (const role of ["teacher", "ta"] as const) {
  test(`S04-12 ${role}: lý do khoá không mời sang chat riêng`, async ({ page, context }) => {
    await openList(page, context, { [`POST ${T}`]: err(422, "PII_DETECTED", { reasons: [{ type: "PERSONAL_QUESTION", count: 1 }], redacted_text: "x", personal_question: true }) }, role);
    await fillForm(page, "Hỏi", "Điểm thi của sinh viên này?");
    await expect(page.getByLabel("Thẻ")).toHaveAttribute("placeholder", "Ví dụ: tcp, mã hoá");
    await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
    const dlg = page.getByRole("dialog");
    const redact = dlg.getByRole("button", { name: "Ẩn thông tin rồi đăng" });
    await expect(redact).toBeDisabled();
    await expect(redact).toHaveAttribute("title", "Nội dung vẫn có thông tin riêng tư. Hãy sửa bài.");
    await expect(dlg.getByRole("button", { name: "Chuyển sang chat riêng" })).toHaveCount(0);
  });
}

test("offline keeps draft: mất mạng giữ chữ, gửi lại cùng khoá; reload keeps draft", async ({ page, context }) => {
  let offline = true; // apiClient tự thử lại POST có khoá → mất mạng kéo dài tới khi test bật lại
  const calls = await openList(page, context, { [`POST ${T}`]: (r) => (offline ? r.abort("failed") : r.fulfill(json(view([]), 201))) });
  await fillForm(page, "Hỏi", "Câu hỏi sạch về Điều 5");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /kết nối/i })).toBeVisible();
  await expect(page.getByLabel(/Nội dung/)).toHaveValue("Câu hỏi sạch về Điều 5");
  offline = false;
  await page.getByRole("button", { name: "Đăng lại" }).click(); // P-11-78: SRS FEAT-private-chat-pii §7 «Đăng lại»
  await expect(page.locator("[data-part=thread-form]")).toHaveCount(0);
  const posts = calls.filter((c) => c.method === "POST" && c.path === T);
  expect(new Set(posts.map((c) => c.headers["idempotency-key"])).size).toBe(1);
});

test("chưa kiểm được bài (503): «Chưa đăng được, thử lại sau.», giữ chữ, không hộp thoại riêng tư; gửi lại cùng khoá thì đăng", async ({ page, context }) => {
  let down = true;
  const calls = await openList(page, context, { [`POST ${T}`]: (r) => r.fulfill(down ? err(503, "POST_CHECK_UNAVAILABLE") : json(view([]), 201)) });
  await fillForm(page, "Hỏi", "Câu hỏi sạch về Điều 5");
  await page.locator("[data-part=thread-form]").getByRole("button", { name: "Đăng" }).click();
  await expect(page.getByText("Chưa đăng được, thử lại sau.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel(/Tiêu đề/)).toHaveValue("Hỏi");
  await expect(page.getByLabel(/Nội dung/)).toHaveValue("Câu hỏi sạch về Điều 5");
  down = false;
  await page.getByRole("button", { name: "Đăng lại" }).click();
  await expect(page.locator("[data-part=thread-form]")).toHaveCount(0);
  const posts = calls.filter((c) => c.method === "POST" && c.path === T);
  expect(posts).toHaveLength(2);
  expect(new Set(posts.map((c) => c.headers["idempotency-key"])).size).toBe(1);
});

test("reload keeps draft", async ({ page, context }) => {
  await openList(page, context);
  await fillForm(page, "Tiêu đề nháp", "Nội dung nháp");
  await page.waitForTimeout(2500);
  await page.reload();
  await ask(page).click();
  await expect(page.getByLabel(/Tiêu đề/)).toHaveValue("Tiêu đề nháp");
  await expect(page.getByLabel(/Nội dung/)).toHaveValue("Nội dung nháp");
});

test("exam lock: ô soạn khoá kèm giờ mở lại", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  await context.route("**/api/v1/me/exam-lock", (r) => r.fulfill(json({ locked: true, until: new Date(Date.now() + 30 * 60_000).toISOString() })));
  await threadApi(page, { [`GET ${T}`]: list() });
  await page.goto("/threads");
  await ask(page).click();
  await expect(page.getByText(/Đăng bài tạm khóa trong lúc bạn làm bài thi\. Dùng lại được sau \d{2}:\d{2}\./)).toBeVisible();
  await expect(page.getByLabel(/Nội dung/)).toBeDisabled();
});

test("student detail: nhãn Trợ lý AI + Chờ giảng viên xác nhận, nguồn mở tại chỗ, KHÔNG có độ tin cậy / nút duyệt", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  await threadApi(page, { [`GET ${T}/${TID}`]: json(view()), [`GET ${T}/${TID}/similar`]: json({ items: [{ id: "x9", title: "Thi lại mấy lần", preview: "p" }] }) });
  await page.goto(`/threads/${TID}`);
  await expect(page.locator("[data-part=ai-post]")).toContainText("Trợ lý AI");
  await expect(page.locator("[data-part=ai-post]")).toContainText("Chờ giảng viên xác nhận");
  await page.getByRole("button", { name: /Quy chế học vụ/ }).click();
  await expect(page.getByText("Sinh viên được thi lại một lần.").last()).toBeVisible();
  await expect(page.getByText(/Độ tin cậy/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Xác nhận" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Thi lại mấy lần" })).toBeVisible();
});

test("S04-1 @390: tiêu đề 200 ký tự liền, một Panel, bốn phần đúng thứ tự", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await asDemo(context, "student", { person: "sv-2" });
  const title = "Đ".repeat(200);
  await threadApi(page, { [`GET ${T}/${TID}`]: json(view([aiPost()], { title, tags: ["tcp".repeat(80)] })), [`GET ${T}/${TID}/similar`]: json({ items: [{ id: "x9", title: "Câu gần giống" }] }) });
  await page.goto(`/threads/${TID}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const panel = page.locator("main [data-ep-panel]");
  await expect(panel).toHaveCount(1);
  const sections = panel.locator(":scope > [data-ep-panel-section]");
  await expect(sections).toHaveCount(4);
  await expect(sections.nth(0).locator("[data-part=thread-question]")).toBeVisible();
  await expect(sections.nth(1).locator("[data-part=thread-posts]")).toBeVisible();
  await expect(sections.nth(2).getByLabel("Bình luận")).toBeVisible();
  await expect(sections.nth(3).getByRole("heading", { name: "Câu hỏi tương tự" })).toBeVisible();
  expect(await sections.evaluateAll((el) => el.slice(1).map((x) => getComputedStyle(x).borderTopWidth))).toEqual(["1px", "1px", "1px"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("S04-1 @390: từ liền dài không làm tràn danh sách, chi tiết hay Câu hỏi tương tự", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const title = "Đ".repeat(200);
  const wideTag = "w".repeat(30);
  const longTag = "tcp".repeat(80);
  const related = "T".repeat(200);
  await openList(page, context, {
    [`GET ${T}`]: list([row({ title, body: "N".repeat(500), tags: [wideTag] })]),
    [`GET ${T}/${TID}`]: json(view([aiPost()], { title, tags: [wideTag, longTag] })),
    [`GET ${T}/${TID}/similar`]: list([{ id: "x9", title: related }]),
  });
  const overflow = () => page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  const question = page.locator("[data-part=thread-list]").getByRole("link", { name: new RegExp(title) });
  await expect(question).toBeVisible();
  expect(await overflow(), "danh sách").toBe(0);
  await question.click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: related })).toBeVisible();
  expect(await overflow(), "chi tiết và câu hỏi tương tự").toBe(0);
  for (const tag of [wideTag, longTag]) {
    const fit = await page.getByText(`#${tag}`, { exact: true }).evaluate((el) => {
      const panel = el.closest("[data-ep-panel]")!.getBoundingClientRect();
      const range = new Range();
      range.selectNodeContents(el);
      return Array.from(range.getClientRects()).every((r) => r.left >= panel.left && r.right <= panel.right);
    });
    expect(fit, `thẻ ${tag.length} ký tự nằm trong Panel`).toBe(true);
  }
});

test("U04-02: bình luận chưa gửi còn sau tải lại; phiên ngoài lớp không thấy bài hay ô soạn", async ({ page, context, browser }) => {
  await asDemo(context, "student", { person: "sv-2" });
  const calls = await threadApi(page, { [`GET ${T}/${TID}`]: json(view()), [`GET ${T}/${TID}/similar`]: list([]) });
  await page.goto(`/threads/${TID}`);
  const reply = page.getByLabel("Bình luận");
  await reply.fill("Nháp hỏi thêm về Điều 5");
  await expect(page.locator("[data-part=reply-form]")).toContainText("Đã lưu nháp");
  await page.reload();
  await expect(reply).toHaveValue("Nháp hỏi thêm về Điều 5");
  expect(calls.some((c) => c.method === "POST" && c.path === `${T}/${TID}/posts`)).toBe(false);

  const outsider = await browser.newContext();
  try {
    await asDemo(outsider, "student", { person: "sv-1" });
    const other = await outsider.newPage();
    await threadApi(other, { [`GET ${T}/${TID}`]: err(403, "FORBIDDEN"), [`GET ${T}/${TID}/similar`]: err(403, "FORBIDDEN") });
    await other.goto(`/threads/${TID}`);
    await expect(other.getByRole("button", { name: "Thử lại" })).toBeVisible();
    await expect(other.getByText("Điều 5 quy chế", { exact: true })).toHaveCount(0);
    await expect(other.getByLabel("Bình luận")).toHaveCount(0);
  } finally {
    await outsider.close();
  }
});

test("U04-05: Staff @1440 thấy lý do chưa trả lời, không có tương tự vẫn bình luận", async ({ page, context }) => {
  await asDemo(context, "ta");
  await threadApi(page, {
    [`GET ${T}/${TID}`]: json(view([], { ai_state: "SKIPPED" })),
    [`GET ${T}/${TID}/similar`]: list([]),
  });
  await page.goto(`/threads/${TID}`);
  await expect(page.getByText(/Trợ lý AI chưa trả lời:/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Câu hỏi tương tự" })).toHaveCount(0);
  await expect(page.locator("main [data-ep-panel]")).toHaveCount(1);
  const reply = page.getByLabel("Bình luận");
  await reply.fill("Nội dung bình luận đang soạn");
  await expect(page.locator("[data-part=reply-form]")).toContainText("Đã lưu nháp");
  await page.reload();
  await expect(reply).toHaveValue("Nội dung bình luận đang soạn");
});

test("S04-2: lỗi 404 giữ đầu trang Câu hỏi và lối thử lại", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  await threadApi(page, { [`GET ${T}/${TID}`]: err(404, "NOT_FOUND") });
  await page.goto(`/threads/${TID}`);
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Câu hỏi", exact: true })).toBeVisible();
});

// M5 (techlead-ui 2026-11-25): thân bài và bình luận là Markdown như bản nháp AI; chú thích HTML của docling không lộ; «⋯» cuối hàng meta (không rơi xuống hàng riêng).
const MD = "Các bước:\n- Mã hoá\n- Giải mã\n<!-- formula-not-decoded -->\n\nKết luận **quan trọng**";
for (const [w, h] of [[1440, 900], [375, 812]] as const) {
  test(`thread detail @${w}: thân bài + bình luận render Markdown, không lộ «<!--»; ⋯ cùng hàng với tên tác giả`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await asDemo(context, "student", { person: "sv-2" });
    const human = { id: "p9", kind: "HUMAN", author: { full_name: "Lê Thị Bình", role: "STUDENT", is_me: false }, body: MD, version: 1, created_at: "2026-10-11T01:30:00Z", citations: [] };
    await threadApi(page, { [`GET ${T}/${TID}`]: json(view([human], { body: MD, tags: ["quy-che", "tuan-3", "mat-ma"] })), [`GET ${T}/${TID}/similar`]: json({ items: [] }) });
    await page.goto(`/threads/${TID}`);
    const q = page.locator("[data-part=thread-question]");
    await expect(q.getByRole("listitem")).toHaveCount(2);
    await expect(q.locator("strong")).toHaveText("quan trọng");
    const c = page.locator("[data-part=thread-posts]");
    await expect(c.locator("[data-part=markdown] li")).toHaveCount(2);
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/<!--|formula-not-decoded|^- /m);
    expect(await q.locator("[data-part=markdown] ul").evaluate((e) => getComputedStyle(e).listStyleType)).toBe("disc"); // base.css reset list-style: danh sách phải còn dấu đầu dòng
    const who = await q.getByText("Ngô Ngọc Cẩm").boundingBox();
    const menu = await q.getByRole("button", { name: "Tuỳ chọn bài" }).boundingBox();
    expect(Math.abs(menu!.y + menu!.height / 2 - (who!.y + who!.height / 2))).toBeLessThan(24); // cùng hàng với tên tác giả
  });
}

test("trạng thái AI chưa trả lời chỉ xuất hiện ở chi tiết của người đăng", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await asDemo(context, "student", { person: "sv-2" });
  let own = true;
  await threadApi(page, {
    [`GET ${T}/${TID}`]: (r) => r.fulfill(json(view([], own ? { ai_unanswered: true, author: { full_name: "Ngô Ngọc Cẩm", role: "STUDENT", is_me: true } } : {}))),
    [`GET ${T}/${TID}/similar`]: json({ items: [] }),
  });
  await page.goto(`/threads/${TID}`);
  const detail = page.locator("[data-part=thread-question]");
  const status = detail.getByText("Trợ lý AI chưa trả lời câu hỏi này.", { exact: true });
  await expect(status).toHaveCount(1);
  await expect(page.locator("[data-part=thread-posts]")).toHaveCount(0);
  await page.reload();
  await expect(status).toBeVisible();
  own = false;
  await page.reload();
  await expect(detail.getByText("Ngô Ngọc Cẩm")).toBeVisible();
  await expect(status).toHaveCount(0);
});

test("list preview: chú thích HTML của docling không lộ ở đoạn trích", async ({ page, context }) => {
  await openList(page, context, { [`GET ${T}`]: list([row({ id: "c1", title: "T1", preview: "- Mã hoá đối xứng\n<!-- formula-not-decoded -->\nKhoá chung" })]) });
  await expect(page.locator("[data-part=thread-list] p")).toHaveText("Mã hoá đối xứng Khoá chung");
});

test("staff review: Xác nhận / Chỉnh sửa / Loại cạnh bản nháp, độ tin cậy 0,72", async ({ page, context }) => {
  await asDemo(context, "ta");
  let state = "PENDING";
  const calls = await threadApi(page, {
    [`GET ${T}/${TID}`]: (r) => r.fulfill(json(view([aiPost({ verification_state: state, confidence: "0.720", rejected: state === "REJECTED" })], { ai_state: "ANSWERED" }))),
    [`GET ${T}/${TID}/similar`]: json({ items: [] }),
    [`POST /courses/${COURSE}/posts/${PID}/verify`]: (r) => { state = "VERIFIED"; return r.fulfill(json(aiPost({ verification_state: "VERIFIED" }))); },
    [`PUT /courses/${COURSE}/posts/${PID}/correct`]: (r) => { state = "CORRECTED"; return r.fulfill(json(aiPost({ verification_state: "CORRECTED" }))); },
    [`POST /courses/${COURSE}/posts/${PID}/reject`]: (r) => { state = "REJECTED"; return r.fulfill(json(aiPost({ verification_state: "REJECTED" }))); },
  });
  await page.goto(`/threads/${TID}`);
  await expect(page.getByText("Độ tin cậy 0,72")).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.locator("[data-part=ai-post]")).toContainText("Đã được giảng viên xác nhận");
  await page.getByRole("button", { name: "Chỉnh sửa" }).click();
  await page.getByLabel("Bản sửa").fill("Bản đã sửa.");
  await page.getByRole("button", { name: "Lưu bản sửa" }).click();
  await expect(page.locator("[data-part=ai-post]")).toContainText("Đã sửa bởi giảng viên");
  expect(JSON.parse(calls.find((c) => c.method === "PUT")!.body)).toEqual({ body: "Bản đã sửa.", version: 1 });
  await page.getByRole("button", { name: "Thêm hành động" }).click();
  await page.getByRole("menuitem", { name: "Loại" }).click();
  await expect(page.getByText("Đã loại câu trả lời của Trợ lý AI")).toBeVisible();
});

test("staff review menu (DEF-R7-12, DESIGN §13): mục loại bản nháp AI ghi «Loại khỏi tri thức»", async ({ page, context }) => {
  await asDemo(context, "ta");
  await threadApi(page, {
    [`GET ${T}/${TID}`]: (r) => r.fulfill(json(view([aiPost({ verification_state: "PENDING", confidence: "0.720" })], { ai_state: "ANSWERED" }))),
    [`GET ${T}/${TID}/similar`]: json({ items: [] }),
  });
  await page.goto(`/threads/${TID}`);
  await page.getByRole("button", { name: "Thêm hành động" }).click();
  await expect(page.getByRole("menuitem", { name: "Loại khỏi tri thức", exact: true })).toBeVisible();
});

test("375: danh sách và soạn không tràn ngang", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page, context);
  await ask(page).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

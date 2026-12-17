import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./support/env";
import { settleGoto } from "./support/hydrate";
import { mockStudentToday } from "./support/screens";
import { asDemo } from "./support/session";

// OPS-VPS (landing): `/` chưa đăng nhập → trang giới thiệu tĩnh; đã đăng nhập → "Hôm nay"; route sâu vẫn về /login?next=.
test.beforeEach(({ page }) => settleGoto(page));
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng");
});

const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
const anonymous = (page: Page) => page.route("**/api/v1/auth/refresh", (r) => r.fulfill({ status: 401, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "UNAUTHENTICATED", message: "x", trace_id: "c".repeat(32) }) }));

test("landing anonymous: tiêu đề, nút Đăng nhập / Tạo tài khoản, chân trang, không gọi API nào (kể cả refresh), không tài khoản demo", async ({ page }) => {
  const api: string[] = [];
  page.on("request", (q) => q.url().includes("/api/v1/") && api.push(new URL(q.url()).pathname));
  await anonymous(page);
  await page.goto("/");
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vận hành lớp học có trợ lý AI");
  await expect(page.locator("[data-part=landing]").getByRole("link", { name: "Đăng nhập" }).first()).toBeVisible();
  await expect(page.locator("[data-part=landing]").getByRole("link", { name: "Đăng nhập" }).first()).toHaveAttribute("href", "/login");
  await expect(page.getByRole("link", { name: "Tạo tài khoản" }).first()).toHaveAttribute("href", "/register");
  await expect(page.getByText("Đồ án tốt nghiệp · Lê Văn Quang Trung")).toBeVisible();
  await expect(page.getByRole("link", { name: "Mã nguồn trên GitHub" })).toHaveAttribute("href", /github\.com\/kagamikuro1024\/EduPilot-v2$/);
  await expect(page.getByText("Ảnh và ví dụ dùng dữ liệu mô phỏng.")).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/@edupilot\.local|Edupilot#|mật khẩu mặc định/i);
  await expect(page.locator("[data-part=landing] main > section, [data-part=landing] > footer")).toHaveCount(9);
  await expect(page.locator("[data-part=landing] h2")).toHaveText(["Cả học phần trong một nơi", "Từ bài tự luận đến sổ điểm", "EduPilot trong ba màn", "Che thông tin nhận diện", "Kết quả trên dữ liệu mô phỏng", "Việc của giảng viên và sinh viên", "Thiết kế cho cả học phần", "Lớp của bạn trên EduPilot"]);
  await expect(page.locator("[data-part=sidebar]:visible, [data-part=topbar]:visible")).toHaveCount(0); // không khung ứng dụng
  expect(api).toEqual([]); // US-21: máy chưa từng đăng nhập thì `/` không gọi làm mới phiên
  await page.getByRole("link", { name: "Đăng nhập" }).first().click();
  await expect(page).toHaveURL(`${BASE_URL}/login`);
});

test("landing có cờ 'đã từng đăng nhập' ⇒ vẫn gọi làm mới phiên (US-21 AC2); mất cờ vẫn thấy giới thiệu", async ({ page }) => {
  const refresh: string[] = [];
  page.on("request", (q) => q.url().includes("/api/v1/auth/refresh") && refresh.push(q.method()));
  await anonymous(page);
  await page.addInitScript(() => localStorage.setItem("ep_returning", "1"));
  await page.goto("/");
  await expect.poll(() => refresh.length).toBeGreaterThan(0);
});

test("landing mất cờ nhưng còn cookie: bấm Đăng nhập (chuyển trang trong ứng dụng) thì thử làm mới phiên bằng cookie (US-21 AC3)", async ({ page }) => {
  const refresh: string[] = [];
  page.on("request", (q) => q.url().includes("/api/v1/auth/refresh") && refresh.push(q.method()));
  await anonymous(page);
  await page.goto("/");
  await expect(page.locator("[data-part=landing]")).toBeVisible();
  expect(refresh).toEqual([]); // ở `/` chưa có cờ: không gọi
  await page.getByRole("link", { name: "Đăng nhập" }).first().click();
  await expect(page).toHaveURL(`${BASE_URL}/login`);
  await expect.poll(() => refresh.length).toBe(1);
});

test("landing signed in: đã đăng nhập thì `/` là Hôm nay, không có trang giới thiệu", async ({ page, context }) => {
  await asDemo(context, "student");
  await mockStudentToday(page);
  await page.goto("/");
  await expect(page.locator("[data-part=topbar]")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/Vận hành lớp học/);
  await expect(page.locator("[data-part=landing]")).toHaveCount(0);
  await expect(page).toHaveTitle("Hôm nay · EduPilot");
});

test("landing deep link: /gradebook chưa đăng nhập vẫn về /login?next=", async ({ page }) => {
  await anonymous(page);
  await page.goto("/gradebook");
  await expect(page).toHaveURL(/\/login\?next=%2Fgradebook$/);
});

test("landing back from login: logo ở /login quay về trang giới thiệu", async ({ page }) => {
  await anonymous(page);
  await page.goto("/login");
  await page.getByRole("link", { name: /trang giới thiệu/ }).click();
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(page.locator("[data-part=landing]")).toBeVisible();
});

test("landing stale hint: dấu 'đã từng đăng nhập' nhưng phiên hết hạn → trang giới thiệu hiện, dấu bị gỡ", async ({ page }) => {
  await anonymous(page);
  await page.addInitScript(() => localStorage.setItem("ep_returning", "1"));
  await page.goto("/");
  await expect(page.locator("[data-part=landing]")).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ep_returning"))).toBeNull();
});

for (const width of [1440, 375]) {
  test(`landing responsive ${width}: không cuộn ngang, axe không lỗi nghiêm trọng, ảnh có kích thước`, async ({ page }) => {
    await anonymous(page);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" }); // axe đo hình đã xong, không đo giữa chừng của chuyển động (hết chập chờn color-contrast)
    await page.goto("/");
    await expect(page.locator("[data-part=landing]")).toBeVisible();
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } window.scrollTo(0, 0); }); // nạp hết ảnh lười
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const img of await page.locator("[data-part=landing] img[src^='/landing/']").all()) {
      expect(await img.getAttribute("width")).toBeTruthy();
      expect(await img.getAttribute("height")).toBeTruthy();
      expect((await img.getAttribute("alt"))?.length).toBeGreaterThan(10);
    }
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(res.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    const examples = page.locator("#bai-nop [data-ui]");
    await expect(examples).toHaveCount(3);
    for (const [i, values] of [
      [0, ["Ví dụ duyệt bài", "3,00/4", "2,00/3", "2,50/3", "7,50"]],
      [1, ["Ví dụ duyệt bài", "3,00/4", "2,00", "2,50/3", "8,00"]],
      [2, ["Ví dụ quy chế lớp mẫu", "9,0 × 10%", "8,0 × 30%", "8,3 × 60%", "Nguồn: Quy chế lớp mẫu", "Làm tròn một chữ số thập phân"]],
    ] as const) {
      for (const value of values) await expect(examples.nth(i).getByText(value, { exact: i !== 2 }).first()).toBeVisible();
    }
    const editedRow = examples.nth(1).getByText("Giải thích cách khai thác", { exact: true }).locator("..");
    await expect(editedRow.locator("s")).toHaveText("2,00");
    await expect(editedRow.getByText("2,50/3", { exact: true })).toBeVisible();
    const courseTotal = examples.nth(2).getByText("Điểm học phần", { exact: true }).locator("..");
    await expect(courseTotal.getByText("8,3", { exact: true })).toBeVisible();
  });
}

// UX08-50: có chuyển động, đo axe 700 ms sau khi tải — chữ chưa vào khung không được mờ (opacity luôn 1, chỉ dịch transform).
for (const width of [1440, 375]) {
  test(`landing axe lúc tải (có chuyển động) ${width}: không vi phạm tương phản`, async ({ page }) => {
    await anonymous(page);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.goto("/", { waitUntil: "load" });
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => document.documentElement.classList.contains("m-on"))).toBe(true);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    const faded = await page.evaluate(() => [...document.querySelectorAll("[data-part=landing] *")].filter((e) => getComputedStyle(e).opacity !== "1" && e.textContent?.trim() && !e.closest("[data-demo],[aria-hidden=true]")).map((e) => e.className).slice(0, 5));
    expect(faded).toEqual([]);
  });
}

test("landing video đầy đủ: không tải khi chưa bấm; `Xem video` mở hộp thoại, Esc đóng; có lời thay cho video không tiếng", async ({ page }) => {
  const media: string[] = [];
  page.on("request", (q) => /\/landing\/gioi-thieu-v1\.(mp4|webm)/.test(q.url()) && media.push(new URL(q.url()).pathname));
  await anonymous(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(media).toEqual([]);
  const dlg = page.locator("[data-part=landing] dialog");
  const video = dlg.locator("video");
  await expect(video).toHaveAttribute("preload", "none");
  expect(await video.evaluate((v: HTMLVideoElement) => v.autoplay || !v.paused)).toBe(false);
  await expect(dlg).toBeHidden();
  const open = page.getByRole("button", { name: "Xem video" });
  await open.click();
  await expect(dlg).toBeVisible();
  await expect(video).toHaveAttribute("poster", "/landing/gioi-thieu-v1.webp");
  expect(media).toEqual([]); // mở hộp thoại vẫn chưa tải video
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(open).toBeFocused();
  // US-UX91-08 AC5: đóng thì dừng và bỏ nguồn; mở lại có nguồn trở lại
  await expect(video.locator("source")).toHaveCount(0);
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).toBe("");
  await open.click();
  await expect(video.locator("source")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator("#video-loi")).toContainText("chỉ giảng viên mới công bố điểm");
});

test("landing đoạn sản phẩm: chạy khi có chuyển động, Tạm dừng / Phát dừng hẳn và nhớ trong phiên; reduce thì đứng ở hình đã xong, không m-on, không nút", async ({ page, browser }) => {
  await anonymous(page);
  await page.goto("/");
  const demo = page.locator("[data-part=landing] [data-demo]");
  const running = () => demo.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
  await expect.poll(running).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains("m-on"))).toBe(true);
  const pause = page.getByRole("button", { name: "Tạm dừng" });
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await pause.click();
  await expect(page.getByRole("button", { name: "Phát tiếp" })).toHaveAttribute("aria-pressed", "true");
  expect(await running()).toBe(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Phát tiếp" })).toBeVisible(); // nhớ trong phiên
  await page.getByRole("button", { name: "Phát tiếp" }).click();
  await expect.poll(running).toBeGreaterThan(0);

  const reduced = await browser.newContext({ reducedMotion: "reduce" });
  const p2 = await reduced.newPage();
  await anonymous(p2);
  await p2.goto("/");
  await expect(p2.locator("[data-part=landing]")).toBeVisible();
  expect(await p2.evaluate(() => document.documentElement.classList.contains("m-on"))).toBe(false);
  expect(await p2.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(p2.getByRole("button", { name: /Tạm dừng|Phát tiếp/ })).toBeHidden();
  await expect(p2.locator("[data-part=landing] [data-demo]").getByText("Đã duyệt").first()).toHaveCSS("opacity", "1"); // hình đã xong
  await reduced.close();
});

test("landing hiện theo cuộn: khối số đo chỉ dịch tới khi cuộn tới (opacity luôn 1); 146 đếm lên rồi đứng; reduce hiện đủ ngay (AC9, AC14, AC15, P-11-40)", async ({ page }) => {
  await anonymous(page);
  await page.goto("/");
  const stat = page.locator("#so-do li").filter({ hasText: "yêu cầu thử:" }).first();
  const num = stat.locator("[data-count]");
  const block = stat.locator(":scope > div"); // khối chữ của số đo
  const opacity = () => block.evaluate((e) => Number(getComputedStyle(e).opacity));
  const shifted = () => block.evaluate((e) => getComputedStyle(e).transform !== "none");
  await expect(page.locator("html")).toHaveClass(/m-armed/); // bộ quan sát đã gắn: từ đây khối mới bị dịch xuống (AC15)
  await expect.poll(shifted).toBe(true);
  expect(await opacity()).toBe(1); // không bao giờ mờ: chữ chưa vào khung vẫn đủ tương phản (UX08-50)
  await stat.scrollIntoViewIfNeeded();
  await expect.poll(shifted).toBe(false);
  expect(await opacity()).toBe(1);
  await expect(num).toHaveText("146");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("[data-part=landing]")).toBeVisible();
  expect(await opacity()).toBe(1);
  expect(await shifted()).toBe(false);
  await expect(num).toHaveText("146");
});

test("landing số liệu: bốn dòng mô phỏng, một ảnh Sổ điểm, ba số thử tải (AC9, AC24, P-11-275/341)", async ({ page }) => {
  await anonymous(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const sec = page.locator("[data-part=landing] section[aria-labelledby=proof-title]");
  await expect(sec.locator("li")).toHaveText([
    "146 yêu cầu thử: 0 lần lọt họ tên hoặc mã số trong danh sách lớp.",
    "Phát hiện 96/100 mẫu có thông tin cần che, trong bộ 200 mẫu mô phỏng.",
    "30/30 điểm học phần trong bộ kiểm thử khớp bảng tính tay.",
    "Trong bài thử với AI mô phỏng, chấm theo lô làm thời gian tới chữ đầu tiên tăng 0,05%.",
  ]);
  await expect(sec.locator("li [data-ui]")).toHaveCount(0);
  await expect(sec.locator("img")).toHaveCount(1);
  await expect(sec.locator("img")).toHaveAttribute("src", "/landing/story-gradebook-v1-1280.webp");
  const tech = page.locator("#ky-thuat");
  await expect(tech.getByRole("heading", { name: "Kết quả thử tải" })).toBeVisible();
  await expect(tech.getByText("Đo trên máy thử với sinh viên mô phỏng.", { exact: true })).toBeVisible();
  await expect(tech.locator("li")).toHaveText([
    /85 ms\s*chat bắt đầu phản hồi \(95% lượt\)/,
    /9,6 ms\s*xử lý một lượt điểm danh \(95% lượt\)/,
    /1,68 giờ\s*chấm 1.000 bài tự luận bằng AI/,
  ]);
  await expect(tech).not.toContainText(/550\+|p95/i);
});

test("landing vai: hai tab Giảng viên / Sinh viên (bấm, mũi tên, ảnh đổi); không script → hai danh sách xếp dọc", async ({ page, browser, browserName }) => {
  await anonymous(page);
  await page.goto("/");
  const sec = page.locator("[data-part=landing] section[aria-labelledby=roles-title]");
  const tabs = sec.getByRole("tab");
  await expect(tabs).toHaveText(["Giảng viên", "Sinh viên"]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect(sec.locator("dt")).toHaveCount(8);
  await expect(sec.getByText("Hỏi đáp công khai", { exact: true })).toBeAttached();
  expect(await page.locator("[data-part=landing]").innerText()).not.toMatch(/Threads/);
  await expect(sec.getByRole("tabpanel")).toHaveCount(1); // tab bị ẩn khỏi cây truy cập
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(sec.getByText("Chat riêng", { exact: true })).toBeVisible();
  await expect(sec.locator("[data-role-shots] img.is-on")).toHaveAttribute("alt", /điện thoại/); // ảnh đổi theo vai
  await tabs.nth(1).press("ArrowLeft");
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect(sec.getByText("Chấm bài", { exact: true })).toBeVisible();
  await expect(tabs.first()).toBeFocused();
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(tab);
  await expect(sec.getByRole("link", { name: "Tạo tài khoản" })).toBeFocused();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(tabs.first()).toBeFocused();

  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const p2 = await noJs.newPage();
  await anonymous(p2);
  await p2.goto("/");
  const s2 = p2.locator("[data-part=landing] section[aria-labelledby=roles-title]");
  await expect(s2.getByRole("tab")).toHaveCount(0);
  await expect(s2.getByRole("heading", { level: 3 })).toHaveText(["Giảng viên", "Sinh viên"]);
  await expect(s2.getByText("Sổ điểm", { exact: true })).toBeVisible();
  await expect(s2.getByText("Nộp bài tập", { exact: true })).toBeVisible();
  await noJs.close();
});

for (const [width, height] of [[375, 812], [390, 844], [1440, 900]]) {
  test(`landing S15-9: bốn mục mỗi vai đọc được ở ${width}, cả khi không có JS`, async ({ page, browser }) => {
    const viewport = { width, height };
    const names = [
      ["Hôm nay", "Chấm bài", "Sổ điểm", "Theo dõi lớp"],
      ["Chat riêng", "Nộp bài tập", "Kết quả của tôi", "Hỏi đáp công khai"],
    ];
    const checkLists = async (p: Page, noJs = false) => {
      const sec = p.locator("#vai");
      const panels = sec.locator("[role=tabpanel]");
      const shots = sec.locator("[data-role-shots]");
      const shotY = async () => (await shots.boundingBox())!.y;
      for (const [i, terms] of names.entries()) {
        if (!noJs) await sec.getByRole("tab").nth(i).click();
        const panel = panels.nth(i);
        await expect(panel.locator("dt")).toHaveText(terms);
        await expect(panel.locator("dd")).toHaveCount(4);
        for (const item of await panel.locator("dt, dd").all()) await expect(item).toBeVisible();
        const box = (await panel.boundingBox())!;
        if (width < 640) expect(await shotY()).toBeGreaterThanOrEqual(box.y + box.height);
        await expect(shots.locator("img.is-on")).toBeVisible();
        if (!noJs) expect((await sec.boundingBox())!.height).toBeLessThanOrEqual(height);
      }
      if (noJs) {
        await expect(sec.getByRole("tab")).toHaveCount(0);
        const [first, second] = await Promise.all([panels.nth(0).boundingBox(), panels.nth(1).boundingBox()]);
        expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
      }
    };

    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await anonymous(page);
    await page.goto("/");
    await checkLists(page);

    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport });
    try {
      const p2 = await noJs.newPage();
      await anonymous(p2);
      await p2.goto(`${BASE_URL}/`);
      await checkLists(p2, true);
    } finally {
      await noJs.close();
    }
  });
}

test("landing khung ghim: ở 1440 khung dính và ba màn đổi theo cuộn; ở 1024 và reduce xếp dọc không ghim", async ({ page }) => {
  await anonymous(page);
  const story = page.locator("[data-part=landing] section[aria-labelledby=story-title]");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(story).toHaveClass(/is-pinned/);
  expect(await story.locator(":scope > div").evaluate((e) => getComputedStyle(e).position)).toBe("sticky");
  const current = () => story.locator("[aria-current=true] h3").textContent();
  await story.scrollIntoViewIfNeeded();
  const box = (await story.boundingBox())!;
  await page.evaluate((y) => window.scrollTo(0, y), box.y + (await page.evaluate(() => window.scrollY)) + 1.4 * 900);
  await expect.poll(current).toBe("Sổ điểm có giải trình");
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(story).not.toHaveClass(/is-pinned/);
  await expect(story.locator("img")).toHaveCount(3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(story).not.toHaveClass(/is-pinned/);
});

// P-107-12 / TL-1 §13.1: trạng thái mặc định phải HIỆN ảnh; chuyển động chỉ thêm lên
test("landing ảnh không bao giờ trống: giảm chuyển động, không script và 390 px đều thấy ảnh khung ghim và ảnh vai", async ({ page, browser }) => {
  await anonymous(page);
  const visible = (p: Page, sel: string) => p.locator(sel).evaluateAll((es) => es.filter((e) => getComputedStyle(e).opacity === "1" && e.getBoundingClientRect().height > 0).length);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("[data-part=landing]")).toBeVisible();
  expect(await visible(page, "[data-story-shots] img")).toBe(1);
  expect(await visible(page, "[data-role-shots] img")).toBe(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  expect(await visible(page, "[data-story-shots] img")).toBe(1);
  expect(await visible(page, "[data-role-shots] img")).toBe(1);

  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const p2 = await noJs.newPage();
  await anonymous(p2);
  await p2.goto("/");
  expect(await visible(p2, "[data-story-shots] img")).toBe(1);
  expect(await visible(p2, "[data-role-shots] img")).toBe(1);
  await noJs.close();
});

for (const [width, dpr, story, other] of [[1440, 1, 1280, 1280], [390, 1, 640, 640], [390, 2, 800, 1280]]) {
  test(`landing S15-7: nguồn ảnh được chọn ở ${width}px × ${dpr}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: dpr, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      await anonymous(page);
      await page.goto(`${BASE_URL}/`);
      for (const [area, name, size] of [
        ["#ba-man", "story-chat-v1", story],
        ["#ba-man", "story-review-v1", story],
        ["#ba-man", "story-gradebook-v1", story],
        ["#so-do", "story-gradebook-v1", 1280],
        ["#vai", "giang-vien-hom-nay", other],
        ["#vai", "sinh-vien-375-hom-nay", 360],
        ["footer", "giang-vien-so-diem", other],
      ] as const) {
        const shot = page.locator(`${area} img[src^="/landing/${name}-"]`);
        await shot.scrollIntoViewIfNeeded();
        await expect.poll(() => shot.evaluate((img: HTMLImageElement) => img.naturalWidth ? new URL(img.currentSrc).pathname : "")).toBe(`/landing/${name}-${size}.webp`);
        const frame = shot.locator("..");
        await expect(frame).toHaveCSS("border-top-width", "1px");
        await expect(frame).toHaveCSS("border-top-left-radius", "12px");
        await expect(frame).toHaveCSS("box-shadow", "none");
      }
    } finally {
      await context.close();
    }
  });
}

test("landing AC16: có thẻ og:* để chia sẻ liên kết", async ({ page }) => {
  await anonymous(page);
  await page.goto("/");
  for (const p of ["og:title", "og:description", "og:image", "og:type"]) await expect(page.locator(`meta[property="${p}"]`)).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /EduPilot/);
  const desc = "EduPilot hỗ trợ hỏi đáp, chấm bài và tính điểm theo quy chế học phần.";
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", desc);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", desc);
});

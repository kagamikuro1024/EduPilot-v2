import { chromium } from "@playwright/test";
import fs from "node:fs";
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const sizes = [[1440, 900, "d"], [390, 844, "m"], [1024, 768, "t"]];
for (const [w, h, n] of sizes) {
  for (const rm of ["reduce", "no-preference"]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: rm, locale: "vi-VN", deviceScaleFactor: n === "m" ? 2 : 1 });
    const p = await ctx.newPage();
    await p.goto("http://localhost:3310/", { waitUntil: "networkidle" });
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
    await p.waitForTimeout(1500);
    if (rm === "reduce") await p.screenshot({ path: `${out}/${n}-full.png`, fullPage: true });
    // từng màn theo cuộn (có chuyển động: hình như người xem thấy)
    const H = await p.evaluate(() => document.body.scrollHeight);
    let i = 0;
    for (let y = 0; y < H && i < 14; y += h, i++) {
      await p.evaluate((yy) => window.scrollTo(0, yy), y);
      await p.waitForTimeout(rm === "reduce" ? 200 : 1400);
      await p.screenshot({ path: `${out}/${n}-${rm === "reduce" ? "r" : "a"}-${String(i).padStart(2, "0")}.png` });
    }
    await ctx.close();
  }
}
await b.close();

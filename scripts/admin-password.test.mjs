// Chạy: node --test scripts/admin-password.test.mjs
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { adminPassword } from "./admin-password.mjs";

const file = (body) => {
  const p = path.join(mkdtempSync(path.join(tmpdir(), "adm-")), "admin-login.txt");
  writeFileSync(p, body);
  return p;
};
const withEnv = (env, fn) => {
  const keep = { ...process.env };
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_LOGIN_FILE;
  Object.assign(process.env, env);
  try { return fn(); } finally { process.env = keep; }
};

test("biến môi trường thắng tệp", () => {
  withEnv({ ADMIN_PASSWORD: "bien", ADMIN_LOGIN_FILE: file("ADMIN_PASSWORD=tep\n") }, () => assert.equal(adminPassword("seed"), "bien"));
});
test("đọc dòng ADMIN_PASSWORD trong tệp", () => {
  withEnv({ ADMIN_LOGIN_FILE: file("admin@edupilot.local\nADMIN_PASSWORD=a=b\n") }, () => assert.equal(adminPassword("seed"), "a=b"));
});
test("tệp chỉ định mà thiếu dòng hoặc không tồn tại → báo lỗi, không lặng lẽ dùng mật khẩu seed", () => {
  withEnv({ ADMIN_LOGIN_FILE: file("admin@edupilot.local\n") }, () => assert.throws(() => adminPassword("seed")));
  withEnv({ ADMIN_LOGIN_FILE: "/khong/co" }, () => assert.throws(() => adminPassword("seed")));
});

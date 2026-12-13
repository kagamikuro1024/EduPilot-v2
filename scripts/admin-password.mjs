// Mật khẩu của admin@ cho các script đăng nhập quản trị. Không bao giờ in.
// Thứ tự: biến ADMIN_PASSWORD → tệp ADMIN_LOGIN_FILE (mặc định secrets/admin-login.txt, dòng `ADMIN_PASSWORD=…`) → mật khẩu seed (stack dev: admin dùng chung).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE = fileURLToPath(new URL("../secrets/admin-login.txt", import.meta.url));

export function adminPassword(seedPassword) {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const file = process.env.ADMIN_LOGIN_FILE || DEFAULT_FILE;
  if (!existsSync(file)) {
    if (process.env.ADMIN_LOGIN_FILE) throw new Error("Không đọc được ADMIN_LOGIN_FILE.");
    return seedPassword;
  }
  const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith("ADMIN_PASSWORD="));
  const value = line?.slice("ADMIN_PASSWORD=".length).trim();
  if (!value) throw new Error("Tệp mật khẩu admin thiếu dòng ADMIN_PASSWORD=.");
  return value;
}

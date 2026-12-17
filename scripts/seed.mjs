// Dữ liệu mẫu của P2 (FEAT-course-foundation US-P2-12, SRS 4.8): 2 lớp × 30 sinh viên dựng bằng CHÍNH API thật của gateway,
// nên chạy seed cũng là kiểm F1 + F2 đầu cuối. Không INSERT, không route _test; chỉ `fetch` và `node:` chuẩn (Node >= 24 và Bun). Ngoại lệ DUY NHẤT (bước 15–16, SRS crm-360 4.10): ba lệnh
// `gateway admin seed-study-time | seed-age | crm-risk-run` cho việc phải ghi thời gian QUÁ KHỨ (API không có); chỉ chạy khi APP_ENV là dev / test.
//
//   node scripts/seed.mjs [--if-empty] [--verbose]      pnpm seed
//   node scripts/seed.mjs --threads-only              chỉ lớp demo Threads 761989 và tài khoản liên quan
//
// Biến: API_URL (https://localhost/api/v1), MAILPIT_URL (http://localhost:8025), SEED_DEFAULT_PASSWORD, SEED_RNG (20261029),
//       SEED_BASE_DATE (hôm nay, YYYY-MM-DD), SEED_ADMIN_CMD (mặc định: docker compose exec gateway /gateway admin create; bước 15–16 dùng cùng tiền tố, bỏ `create`).
// Idempotent: mỗi bước kiểm trạng thái trước khi làm; chạy lại không tạo bản ghi / thư mới.
import { threadCandidate } from "./seed-chunk-text.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANSWER_KEY_LINES, EVENTS, EXAM_PAPER_LINES, THREADS_1, THREADS_2, OUTSIDE, OUTSIDE_PLAN, chatQuestions, chatQuestionsLop2, isTopicD, miniPdf } from "./chat-seed-data.mjs";
import { createHash } from "node:crypto";
import { XLSX_MIME, lop1Column, lop1Faulty, zip } from "./grade-seed-data.mjs";
import { FOREIGN_MAIL, PERSONAL_MAIL, TEAMS_TITLE_04, createBody, loadPlan, sampleText, teamsMeta } from "./assignment-seed-data.mjs";
import { ROSTER1, crmPlan } from "./crm-plan.mjs";
import { findCourse } from "./seed-courses.mjs";
import { meta } from "../benchmarks/lib/meta.mjs";
import { CODE, CODE_ATTEMPTS, EXAM_MCQ, MCQ_STUDENTS, QUESTIONS, SOLUTIONS, mcqAnswers } from "./exam-seed-data.mjs";
import { APPROVED as P9_APPROVED, C2_APPROVED as P9_C2, ESSAYS as P9_ESSAYS, PENDING as P9_PENDING } from "./practice-seed-data.mjs";
import { anchorNowIso } from "./seed-clock.mjs";
import { stackMismatch } from "./seed-stack.mjs";
import { adminPassword } from "./admin-password.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const IF_EMPTY = argv.includes("--if-empty");
const THREADS_ONLY = argv.includes("--threads-only");
const VERBOSE = argv.includes("--verbose");

// Dữ liệu của cmd/mock-graph (US-P7-11): sinh từ fixtures/teams-plan.csv, không cần stack / DB.
if (argv.includes("--mock-graph")) {
  (await import("./mock-graph-data.mjs")).writeMockGraph(root);
  process.exit(0);
}

// ---- cấu hình --------------------------------------------------------------------------------------------------------
function envFileValue(key) {
  for (const f of [".env.local", ".env.example"]) {
    const p = path.join(root, f);
    if (!existsSync(p)) continue;
    const line = readFileSync(p, "utf8").split("\n").find((l) => l.startsWith(`${key}=`));
    if (line) return line.slice(key.length + 1).trim();
  }
  return undefined;
}
const setting = (key, fallback) => process.env[key] || envFileValue(key) || fallback;

// Chặn production TRƯỚC mọi lời gọi mạng / lệnh: NODE_ENV (chỉ biến môi trường tiến trình) HOẶC APP_ENV (môi trường hoặc .env.local) là production (BUG-S2).
for (const [name, value] of [["NODE_ENV", process.env.NODE_ENV], ["APP_ENV", setting("APP_ENV", "dev")]]) {
  if (String(value ?? "").trim().toLowerCase() === "production") {
    console.error(`Seed bị chặn: ${name}=production. Seed chỉ chạy ở môi trường dev / test.`);
    process.exit(1);
  }
}

const API = setting("API_URL", "https://localhost/api/v1").replace(/\/$/, "");
const MAILPIT = setting("MAILPIT_URL", "http://localhost:8025").replace(/\/$/, "");
// DEF-R9.5-19: đặt RỖNG rõ ràng (biến môi trường có mặt nhưng trống) = từ chối, không rơi về .env.local; KHÔNG đặt = đọc .env.local / .env.example (tiện local); giá trị cuối cùng trống / trắng = từ chối.
const PASSWORD = ("SEED_DEFAULT_PASSWORD" in process.env ? process.env.SEED_DEFAULT_PASSWORD : setting("SEED_DEFAULT_PASSWORD", "")).trim();
const ADMIN_PASSWORD = adminPassword(PASSWORD);
const RNG_SEED = Number(setting("SEED_RNG", "20261029"));
if (!PASSWORD) {
  console.error("Thiếu SEED_DEFAULT_PASSWORD (xem .env.example).");
  process.exit(1);
}
const insecureTLS = /^https:\/\/(localhost|127\.0\.0\.1)/.test(API); // chứng chỉ nội bộ của Caddy (dev)
if (insecureTLS) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const ORIGIN = new URL(API).origin;

const DOMAIN = "@edupilot.local";
const SEMESTER = "2026-2027-HK1";
const STEPS = 20;

// ---- tiện ích --------------------------------------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Che mật khẩu và mọi chuỗi giống token trong dòng log (AC11). */
const mask = (s) => String(s).split(PASSWORD).join("***").split(ADMIN_PASSWORD).join("***").replace(/[A-Za-z0-9_-]{40,}/g, "***");
const t0 = Date.now(), marks = [];
const step = (n, text) => { marks.push([n, Date.now()]); console.log(`[${n}/${STEPS}] ${text}`); };
// US-NFR-02 AC1 (P-95-7 Q2): thời gian chạy ghi ở benchmarks/reports/seed-t0.json (`seconds_total`, `seconds_by_step`); bỏ qua khi seed vào stack demo (cổng 80/443/3000).
process.on("exit", (code) => {
  const port = new URL(API).port;
  if (code !== 0 || marks.length === 0 || ["", "80", "443", "3000"].includes(port)) return; // marks rỗng = `--if-empty` không seed: không ghi đè số đo lần chạy thật
  const by = {};
  marks.forEach(([n, at], i) => { by[n] = Math.round(((marks[i + 1]?.[1] ?? Date.now()) - at) / 1000); });
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "benchmarks", "reports");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "seed-t0.json"), JSON.stringify({ meta: meta({ api: API, seed_rng: process.env.SEED_RNG ?? "20261029" }), seconds_total: Math.round((Date.now() - t0) / 1000), seconds_by_step: by }, null, 2));
});
const vlog = (...a) => VERBOSE && console.log("   ", mask(a.join(" ")));

class ApiFail extends Error {
  constructor(method, route, status, body) {
    super(`${method} ${route} → ${status} ${body?.code ?? ""}`);
    this.status = status;
    this.code = body?.code;
    this.body = body;
  }
}

/** Gọi API thật. Trả { status, body }. `ok` liệt kê các mã chấp nhận; mã khác ném ApiFail. 429 thử lại theo Retry-After (≤ 3 lần). */
async function call(method, route, { token, json, form, key, ok = [200, 201, 202, 204] } = {}) {
  let renewedOnce = false;
  for (let attempt = 0; ; attempt++) {
    token = current(token);
    const headers = { Accept: "application/json", Origin: ORIGIN };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (key) headers["Idempotency-Key"] = key.replace(/[^A-Za-z0-9._:-]/g, "-"); // khoá chỉ nhận [A-Za-z0-9._:-]
    if (json !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(API + route, { method, headers, body: form ?? (json === undefined ? undefined : JSON.stringify(json)), tls: { rejectUnauthorized: false } }).catch((e) => {
      throw new Error(`Gateway ${API} chưa sẵn sàng (${e.cause?.code ?? e.message}). Bật stack (pnpm dev) hoặc đặt API_URL, rồi chạy lại.`);
    });
    let body = null;
    if (res.status !== 204) body = await res.json().catch(() => null);
    vlog(method, route, "→", res.status);
    if (res.status === 429 && attempt < 3) {
      await sleep(Math.min(10, Number(body?.retry_after ?? res.headers.get("Retry-After") ?? 2)) * 1000);
      continue;
    }
    if (res.status === 401 && body?.code === "TOKEN_EXPIRED" && !renewedOnce && (token = await renew(token))) { renewedOnce = true; continue; }
    if (!ok.includes(res.status)) throw new ApiFail(method, route, res.status, body);
    return { status: res.status, body, replayed: res.headers.get("Idempotent-Replayed") === "true" };
  }
}

async function login(email) {
  const r = await call("POST", "/auth/login", { json: { email, password: email === "admin" + DOMAIN ? ADMIN_PASSWORD : PASSWORD }, ok: [200, 401, 403, 423, 429] });
  if (r.status !== 200) return null;
  owners.set(r.body.access_token, email);
  return r.body;
}

// Token truy cập sống 15 phút mà một bước seed có thể dài hơn (docling lúc máy tải 938 s): hết hạn thì đăng nhập lại đúng tài khoản đó, thử lại một lần (DEF-Q2-S8-05).
const owners = new Map(); // access token → email
const renewed = new Map(); // token cũ → token mới
const current = (t) => { while (renewed.has(t)) t = renewed.get(t); return t; };
async function renew(old) {
  const email = owners.get(old);
  const s = email ? await login(email) : null;
  if (!s) return null;
  renewed.set(old, s.access_token);
  for (const [k, v] of Object.entries(ctx.tokens)) if (v === old) ctx.tokens[k] = s.access_token;
  return s.access_token;
}

// ---- Mailpit (chỉ để lấy liên kết từ thư) ----------------------------------------------------------------------------
async function mp(route) {
  const res = await fetch(MAILPIT + route);
  if (!res.ok) throw new Error(`Mailpit ${route} → ${res.status}`);
  return res.json();
}

/** Thư gửi tới `addr` có tiêu đề chứa `subject`, MỚI nhất trước. */
async function mailsTo(addr, subject) {
  const r = await mp(`/api/v1/search?query=${encodeURIComponent(`to:${addr}`)}&limit=50`);
  return (r.messages ?? []).filter((m) => m.Subject.includes(subject)).sort((a, b) => (a.Created < b.Created ? 1 : -1));
}

async function linkOf(msgId, re) {
  const m = await mp(`/api/v1/message/${msgId}`);
  return re.exec(m.Text ?? "")?.[1];
}

/** Chờ thư mới nhất (hoặc mới hơn `after`) rồi trích token bằng `re`. */
async function waitToken(addr, subject, re, { after = "", timeoutMs = 90_000 } = {}) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const found = (await mailsTo(addr, subject)).find((m) => m.Created > after);
    const tok = found && (await linkOf(found.ID, re));
    if (tok) return { token: tok, created: found.Created };
    if (Date.now() > until) throw new Error(`Không thấy thư "${subject}" tới ${addr} sau ${timeoutMs / 1000}s (worker gửi thư chưa chạy?)`);
    await sleep(400);
  }
}

const RE_INVITE = /\/invite\/([A-Za-z0-9_-]+)/;
const RE_VERIFY = /verify-email\?token=([A-Za-z0-9_-]+)/;

// ---- dữ liệu mẫu cố định theo hạt giống -----------------------------------------------------------------------------
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(RNG_SEED);
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"];
const DEM = ["Văn", "Thị", "Minh", "Quốc", "Hoàng", "Thanh", "Ngọc", "Đức", "Gia", "Hữu", "Bảo", "Khánh", "Tuấn", "Thu", "Mai", "Anh"];
const TEN = ["An", "Bình", "Chi", "Dũng", "Giang", "Hà", "Hải", "Hiếu", "Hương", "Khoa", "Lan", "Linh", "Long", "Nam", "Phúc", "Quân", "Sơn", "Thảo", "Trang", "Việt", "Yến"];
const usedNames = new Set();
const usedCodes = new Set(["20229001", "20229002", "20229003", "20229004"]);
function genName() {
  for (;;) {
    const n = `${pick(HO)} ${pick(DEM)} ${pick(TEN)}`;
    if (!usedNames.has(n)) {
      usedNames.add(n);
      return n;
    }
  }
}
function genCode() {
  for (;;) {
    const c = `2022${String(1000 + Math.floor(rand() * 8999))}`; // 2022 + 4 chữ số; không phải MSSV thật
    if (!usedCodes.has(c)) {
      usedCodes.add(c);
      return c;
    }
  }
}
const sv = (n) => `sv${String(n).padStart(2, "0")}`;

// Sinh viên có tên cố định (A, B, C, D, "mạo danh", "chưa xác minh").
const NAMED = {
  "sv.gioi": { name: "Vũ Hoàng Giang", code: "20229001" },
  "sv.kha": { name: "Bùi Thanh Khải", code: "20229002" },
  "sv.nguyco": { name: "Ngô Ngọc Cẩm", code: "20229003" },
  "sv.moi": { name: "Lý Thu Minh", code: "20229004" },
  "sv.lech": { name: "Dương Quang Lệch", code: "20229002" }, // MSSV trùng B: kẻ mạo danh
  "sv.chuaxm": { name: "Hồ Văn Chờ", code: genCode() },
};
const accounts = new Map(); // local-part → { email, name, code }
for (const [k, v] of Object.entries(NAMED)) accounts.set(k, { email: k + DOMAIN, ...v });
const roster1 = ["sv.gioi", "sv.kha", "sv.nguyco"];
for (let i = 4; i <= 30; i++) roster1.push(sv(i));
const only2 = [];
for (let i = 31; i <= 51; i++) only2.push(sv(i));
const pending2 = [sv(52), sv(53), sv(54)];
for (const k of [...roster1.slice(3), ...only2, ...pending2]) accounts.set(k, { email: k + DOMAIN, name: genName(), code: genCode() });
const A = accounts.get("sv.gioi").email;

// ---- ngày giờ (Asia/Ho_Chi_Minh) ------------------------------------------------------------------------------------
function baseDate() {
  const given = process.env.SEED_BASE_DATE;
  if (given) return given;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isoWeekday = (ymd) => ((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = thứ Hai

// ---- các bước --------------------------------------------------------------------------------------------------------
const ctx = { tokens: {}, ids: {} };

async function adminLogin() {
  return login("admin" + DOMAIN);
}

async function isSeeded() {
  const a = await adminLogin();
  if (!a) return false;
  for (const code of THREADS_ONLY ? [THREAD_DEMO.code] : ["761987", "761988"]) if (!(await findCourse(call, a.access_token, code))) return false;
  return true;
}

async function step1Admin() {
  step(1, "Admin đầu tiên (gateway admin create)…");
  let s = await adminLogin();
  if (!s) {
    const cmd = process.env.SEED_ADMIN_CMD;
    const args = ["--email", "admin" + DOMAIN, "--name", "Quản trị viên EduPilot"];
    const run = cmd
      ? spawnSync("sh", ["-c", `${cmd} ${args.map((a) => JSON.stringify(a)).join(" ")}`], { cwd: root, input: ADMIN_PASSWORD + "\n", encoding: "utf8" })
      : spawnSync("docker", ["compose", "--env-file", ".env.local", "-f", "docker-compose.local.yml", "-p", process.env.COMPOSE_PROJECT_NAME || "edupilot", "exec", "-T", "gateway", "/gateway", "admin", "create", ...args], { cwd: root, input: ADMIN_PASSWORD + "\n", encoding: "utf8" });
    if (run.status !== 0) throw new Error(`Không tạo được Admin (mã ${run.status}): ${mask(run.stderr || run.error?.message || "")}`);
    s = await adminLogin();
    if (!s) throw new Error("Đã tạo Admin nhưng không đăng nhập được.");
  }
  ctx.tokens.admin = s.access_token;
}

/** Trạng thái tài khoản theo Admin (KHÔNG đăng nhập thử: đăng nhập sai bị tính vào giới hạn thất bại theo IP). null = chưa có. */
async function userState(email) {
  const r = await call("GET", `/admin/users?q=${encodeURIComponent(email)}&limit=10`, { token: ctx.tokens.admin });
  return r.body.items.find((u) => u.email === email) ?? null;
}

async function mustLogin(email) {
  const s = await login(email);
  if (!s) throw new Error(`Không đăng nhập được ${email}`);
  return s;
}

async function loginOrAccept(email, name, role) {
  let user = await userState(email);
  if (!user) {
    const r = await call("POST", "/admin/users", { token: ctx.tokens.admin, key: `seed-invite-${email}`, json: { email, full_name: name, role }, ok: [201, 409] });
    user = r.status === 201 ? r.body : await userState(email);
  }
  if (user.status === "ACTIVE") return mustLogin(email);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { token } = await waitToken(email, "Lời mời tham gia EduPilot", RE_INVITE);
    const acc = await call("POST", "/auth/accept-invite", { json: { token, password: PASSWORD }, ok: [200, 400, 403, 404, 410, 422] });
    if (acc.status === 200) return acc.body;
    await call("POST", `/admin/users/${user.id}/resend-invite`, { token: ctx.tokens.admin, ok: [200, 201, 202, 409, 422] }); // token cũ hết hiệu lực
    await sleep(500);
  }
  throw new Error(`Không nhận được lời mời cho ${email}`);
}

async function step2Staff() {
  step(2, "Mời giảng viên và trợ giảng, nhận lời mời…");
  const t = await loginOrAccept("teacher" + DOMAIN, "TS. Lê Thu Hà", "TEACHER");
  const a = await loginOrAccept("ta" + DOMAIN, "Phạm Quốc Bảo", "TA");
  ctx.tokens.teacher = t.access_token;
  ctx.tokens.ta = a.access_token;
  ctx.ids.teacher = t.user.id;
  ctx.ids.ta = a.user.id;
}

const COURSES = [
  { code: "761987", join: "AN7K2MQ", capacity: undefined },
  { code: "761988", join: "BX4P9TW", capacity: 30 },
];

async function step3Courses() {
  step(3, "Mở hai lớp 761987 / 761988, gán giảng viên và TA…");
  for (const c of COURSES) {
    let row = await findCourse(call, ctx.tokens.admin, c.code);
    if (!row) {
      const body = { subject_code: "INT1006", class_code: c.code, name: "An ninh mạng", semester: SEMESTER, join_code: c.join };
      if (c.capacity) body.capacity = c.capacity;
      const r = await call("POST", "/admin/courses", { token: ctx.tokens.admin, key: `seed-course-${c.code}`, json: body, ok: [201, 409] });
      row = r.status === 201 ? r.body : await findCourse(call, ctx.tokens.admin, c.code);
    }
    ctx.ids[c.code] = row.id;
    const full = await findCourse(call, ctx.tokens.admin, c.code);
    const wantTA = c.code === "761987";
    const hasTeacher = full.teacher?.id === ctx.ids.teacher;
    const hasTA = !wantTA || full.assistants_count >= 1;
    if (!hasTeacher || !hasTA) {
      await call("POST", `/admin/courses/${row.id}/assign`, { token: ctx.tokens.admin, json: { teacher_id: ctx.ids.teacher, ...(wantTA ? { ta_ids: [ctx.ids.ta] } : {}) } });
    }
  }
  // Q1 / Q25: lớp 761988 không cho sinh viên tắt đo thời gian học — TEACHER đặt SAU khi gán giảng viên, TRƯỚC khi có sinh viên (có sinh viên rồi thì khoá: 409 = đã áp dụng).
  {
    const id2 = ctx.ids["761988"];
    const d = (await call("GET", `/courses/${id2}`, { token: ctx.tokens.teacher })).body;
    if (d.allow_study_time_opt_out !== false) {
      await call("PUT", `/courses/${id2}/settings`, { token: ctx.tokens.teacher, json: { allow_study_time_opt_out: false, version: d.settings.version }, ok: [200, 409] });
    }
  }
  // Thông báo nhận lớp tới qua worker (outbox): chờ đủ 2, đánh dấu đã đọc thông báo lớp 1.
  const until = Date.now() + 60_000;
  for (;;) {
    const n = await call("GET", "/notifications?limit=100", { token: ctx.tokens.teacher });
    const assigned = n.body.items.filter((x) => x.type === "COURSE_ASSIGNED");
    if (assigned.length >= 2) {
      const first = assigned.find((x) => x.course_id === ctx.ids["761987"]);
      if (first && !first.read_at) await call("POST", `/notifications/${first.id}/read`, { token: ctx.tokens.teacher });
      return;
    }
    if (Date.now() > until) throw new Error("Giảng viên chưa nhận đủ 2 thông báo nhận lớp (worker chạy chưa?)");
    await sleep(500);
  }
}

async function step4Sessions() {
  step(4, "Tạo buổi học (buổi hôm nay của hai lớp)…");
  const base = baseDate();
  const wd = isoWeekday(base);
  const plan = [
    { code: "761987", total: 15, from: addDays(base, -63), to: addDays(base, 35), start: "09:00", end: "11:30", room: "P.302" },
    { code: "761988", total: 6, from: addDays(base, -21), to: addDays(base, 14), start: "13:30", end: "16:00", room: "P.405" },
  ];
  for (const p of plan) {
    const id = ctx.ids[p.code];
    const have = await call("GET", `/courses/${id}/sessions?limit=100`, { token: ctx.tokens.teacher });
    if (have.body.items.length >= p.total) continue;
    await call("POST", `/courses/${id}/sessions/generate`, {
      token: ctx.tokens.teacher,
      key: `seed-sessions-${p.code}-${p.from}`,
      json: { weekdays: [wd], start_time: p.start, end_time: p.end, room: p.room, from: p.from, to: p.to, exclude_dates: [] },
    });
  }
}

async function loginAcceptRosterInvite(email) {
  const user = await userState(email);
  if (!user) throw new Error(`Import chưa tạo tài khoản ${email}`);
  if (user.status === "ACTIVE") return mustLogin(email);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { token } = await waitToken(email, "Bạn được thêm vào lớp", RE_INVITE);
    const acc = await call("POST", "/auth/accept-invite", { json: { token, password: PASSWORD }, ok: [200, 400, 403, 404, 410, 422] });
    if (acc.status === 200) return acc.body;
    // Lời mời cũ không còn dùng được: đăng ký bằng chính email roster làm gateway gửi lại thư cho CHỦ hộp thư (không tạo gì mới).
    await call("POST", "/auth/register", { json: { email, password: PASSWORD, full_name: accounts.get(email.split("@")[0])?.name ?? "Sinh viên" } });
    await sleep(500);
  }
  throw new Error(`Không nhận được lời mời lớp cho ${email}`);
}

async function activeCount(courseId) {
  const r = await call("GET", `/courses/${courseId}/members?limit=1&status=ACTIVE&role=STUDENT`, { token: ctx.tokens.teacher });
  return r.body.counts.active;
}

async function step5Roster() {
  step(5, "Lớp 761987: nhập danh sách 30 sinh viên, nhận lời mời…");
  const id = ctx.ids["761987"];
  if ((await activeCount(id)) < 30) {
    const lines = ["Email,Họ và tên,MSSV", ...roster1.map((k) => `${accounts.get(k).email},${accounts.get(k).name},${accounts.get(k).code}`)];
    const form = new FormData();
    form.append("file", new Blob([lines.join("\n") + "\n"], { type: "text/csv" }), "roster-761987.csv");
    form.append("send_invites", "true");
    const r = await call("POST", `/courses/${id}/roster/import`, { token: ctx.tokens.teacher, form, key: "seed-roster-761987-v1" });
    if (r.body.errors.length > 0) throw new Error(`Import có ${r.body.errors.length} dòng lỗi`);
  }
  for (const k of roster1) {
    const s = await loginAcceptRosterInvite(accounts.get(k).email);
    ctx.tokens[k] = s.access_token;
  }
}

async function registerVerified(k, { verify = true } = {}) {
  const a = accounts.get(k);
  let user = await userState(a.email);
  if (!user) {
    await call("POST", "/auth/register", { json: { email: a.email, password: PASSWORD, full_name: a.name, student_code: a.code } });
    user = { status: "PENDING_VERIFICATION" };
  }
  if (user.status === "PENDING_VERIFICATION" && verify) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { token } = await waitToken(a.email, "Xác minh email", RE_VERIFY);
      const r = await call("POST", "/auth/verify-email", { json: { token }, ok: [200, 204, 400, 403, 404, 410, 422] });
      if (r.status < 300) break;
      await call("POST", "/auth/resend-verification", { json: { email: a.email }, ok: [200, 202, 204, 429] });
      await sleep(1000);
    }
  }
  const s = await login(a.email);
  if (verify && !s?.user.email_verified) throw new Error(`Chưa xác minh được email của ${k}`);
  return s;
}

async function step6Register() {
  step(6, "Đăng ký, xác minh email và đăng nhập các sinh viên còn lại…");
  for (const k of [...only2, ...pending2, "sv.moi", "sv.lech"]) ctx.tokens[k] = (await registerVerified(k)).access_token;
  await registerVerified("sv.chuaxm", { verify: false }); // cố ý KHÔNG xác minh (vẫn đăng nhập được)
}

async function join(k, code) {
  const r = await call("POST", "/courses/join", { token: ctx.tokens[k], json: { code }, ok: [200, 409] });
  return r;
}

async function step7Class2() {
  step(7, "Lớp 761988: 24 sinh viên vào bằng mã, bật duyệt, 3 sinh viên chờ duyệt…");
  const id = ctx.ids["761988"];
  const code = "BX4P9TW";
  for (const k of [...only2, "sv.gioi", sv(5), sv(6)]) {
    const r = await join(k, code);
    if (r.body?.status === "PENDING") {
      // Lớp đã bật duyệt ở lần chạy trước: người này thuộc 24 sinh viên chính thức ⇒ giảng viên duyệt.
      await call("POST", `/courses/${id}/members/${userId(k)}/approve`, { token: ctx.tokens.teacher, json: {}, ok: [200, 409] });
    }
  }
  const info = await call("GET", `/courses/${id}/join-code`, { token: ctx.tokens.teacher });
  if (!info.body.require_approval) {
    await call("PUT", `/courses/${id}/join-settings`, { token: ctx.tokens.teacher, json: { require_approval: true, version: info.body.version } });
  }
  for (const k of pending2) await join(k, code);
}

const ids = new Map();
function userId(k) {
  return ids.get(k);
}

async function collectIds() {
  for (const k of [...accounts.keys()]) {
    if (!ctx.tokens[k]) continue;
    const me = await call("GET", "/me/profile", { token: ctx.tokens[k] });
    ids.set(k, me.body.id);
  }
}

async function step8Mismatch() {
  step(8, "sv.lech (MSSV trùng B) vào lớp 761987 bằng mã…");
  await join("sv.lech", "AN7K2MQ"); // → PENDING + EMAIL_MISMATCH; sv.moi (D) cố ý không vào lớp nào
}

async function step9Dismiss() {
  step(9, "Giảng viên bỏ qua mục thiết lập của lớp 761987…");
  await call("POST", `/courses/${ctx.ids["761987"]}/setup/dismiss`, { token: ctx.tokens.teacher });
  // Giảng viên chỉ còn MỘT thông báo chưa đọc: nhận lớp 761988. Yêu cầu vào lớp sinh ra khi seed đọc như đã xem.
  // Thông báo JOIN_REQUEST do worker tạo bất đồng bộ (outbox, relay ≈ 0,5 s) SAU bước 7 / 8: chờ đủ (3 chờ duyệt lớp 2 + 1 lệch MSSV lớp 1) rồi mới đánh dấu đọc.
  let n;
  for (let i = 0; i < 40; i++) {
    n = await call("GET", "/notifications?limit=100", { token: ctx.tokens.teacher });
    if (n.body.items.filter((x) => x.type === "JOIN_REQUEST").length >= 4) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (n.body.items.filter((x) => x.type === "JOIN_REQUEST").length < 4) throw new Error("Thông báo yêu cầu vào lớp chưa tới sau 20 s — worker có đang chạy không?");
  for (const x of n.body.items) {
    if (!x.read_at && !(x.type === "COURSE_ASSIGNED" && x.course_id === ctx.ids["761988"])) {
      await call("POST", `/notifications/${x.id}/read`, { token: ctx.tokens.teacher });
    }
  }
}


// ---- bước 10: ngân hàng câu hỏi + hai bài thi mẫu (US-PE-09; SRS FEAT-weekly-exam 4.11) -------------------------------------
// Khoá tự nhiên: `title` của câu / bài trong lớp. Mọi thứ đi qua HTTP API thật (không `_test`, không ghi DB). Seed tạo bài (mở sau ~12 s, đóng sau ~150 s), cho sinh viên làm ngay rồi THOÁT:
// bộ lập lịch của worker tự đóng, chấm và công bố. `scripts/check-exam-seed.mjs` chờ và kiểm.
const EXAM_MCQ_TITLE = "Kiểm tra tuần 9 — Mật mã";
const EXAM_CODE_TITLE = "Kiểm tra tuần 9 — Lập trình";

async function listAll(route, token) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < 20; i++) {
    const r = await call("GET", `${route}${route.includes("?") ? "&" : "?"}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { token });
    out.push(...r.body.items);
    if (!r.body.next_cursor) break;
    cursor = r.body.next_cursor;
  }
  return out;
}

async function waitJob(id, token, label, timeoutMs = 120_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const r = await call("GET", `/jobs/${id}`, { token });
    if (r.body.status === "SUCCEEDED") return r.body;
    if (r.body.status === "FAILED") throw new Error(`Việc ${label} lỗi: ${JSON.stringify(r.body.error)}`);
    if (Date.now() > until) throw new Error(`Việc ${label} quá ${timeoutMs / 1000}s (worker / máy chấm chạy chưa?)`);
    await sleep(700);
  }
}

async function approveQuestion(base, id, token) {
  const cur = await call("GET", `${base}/${id}`, { token });
  if (cur.body.review_status === "APPROVED") return;
  await call("PUT", `${base}/${id}/review`, { token, json: { decision: "APPROVE", version: cur.body.version } });
}

async function seedBank(course, token) {
  const base = `/courses/${course}/questions`;
  let have = new Map((await listAll(base, token)).map((x) => [x.title, x]));
  for (const q of QUESTIONS) {
    let row = have.get(q.title);
    if (!row) {
      const body = { type: q.type, title: q.title, topic: q.topic, difficulty: q.difficulty, stem: q.stem, explanation: q.explanation };
      if (q.type === "TRUE_FALSE") body.value = q.value;
      else {
        body.options = q.options.map((b) => ({ body: b }));
        body.correct = q.correct;
      }
      row = (await call("POST", base, { token, key: `seed-q-${q.title}`, json: body })).body;
    }
    await approveQuestion(base, row.id, token);
  }
  // 5 câu AI_DRAFT ở PENDING (nhà cung cấp `fake` của cổng LLM): chỉ gọi khi chưa đủ (khoá mới mỗi lần để không phát lại một việc đã FAILED)
  const all = await listAll(base, token);
  have = new Map(all.map((x) => [x.title, x]));
  const drafts = all.filter((x) => x.origin === "AI_DRAFT"); // theo danh sách, KHÔNG theo Map: `fake` đặt cùng một tiêu đề cho mọi câu
  // nhà cung cấp `fake` trả ĐÚNG 1 câu mỗi lần gọi → mỗi câu thiếu một việc gợi ý (count: 1)
  for (let n = drafts.length; n < 5; n++) {
    const r = await call("POST", `${base}/suggest`, { token, key: `seed-suggest-${Date.now()}-${n}`, json: { kind: "MCQ", topic: "Mạng máy tính", difficulty: "MEDIUM", count: 1 } });
    await waitJob(r.body.job_id, token, "gợi ý câu hỏi", 90_000);
  }
  // hai bài code: 2 test mẫu + 3 test ẩn, lời giải mẫu đã xác minh
  for (const p of CODE) {
    const title = `Bài code — ${p.title}`;
    let row = have.get(title);
    if (row?.review_status === "APPROVED") continue;
    if (!row) row = (await call("POST", base, { token, key: `seed-code-${p.slug}`, json: { type: "CODE", title, topic: p.topic, stem: p.stem } })).body;
    const cur = (await call("GET", `${base}/${row.id}`, { token })).body;
    await call("PUT", `${base}/${row.id}/code`, {
      token,
      json: { languages: p.languages, time_limit_ms: 2000, memory_limit_mb: 128, checker: "EXACT", starter_code: { cpp17: "#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  return 0;\n}\n" }, reference: { language: "cpp17", source: p.reference }, version: cur.version },
    });
    const existing = await call("GET", `${base}/${row.id}/testcases?limit=100`, { token });
    if (existing.body.items.length < p.tests.length) {
      for (const [i, t] of p.tests.entries()) await call("POST", `${base}/${row.id}/testcases`, { token, json: { name: t.name, input: t.input, expected: t.expected, is_sample: t.sample, weight: p.weights[i] } });
    }
    const all = (await call("GET", `${base}/${row.id}/testcases?limit=100`, { token })).body.items;
    await call("POST", `${base}/${row.id}/testcases/approve`, { token, json: { ids: all.map((t) => t.id) } });
    const v = await call("POST", `${base}/${row.id}/reference/verify`, { token, key: `seed-verify-${p.slug}` });
    const done = await waitJob(v.body.job_id, token, `xác minh lời giải ${p.slug}`);
    if (done.result && done.result.ok === false) throw new Error(`Lời giải mẫu ${p.slug} không đạt: ${JSON.stringify(done.result)}`);
    await approveQuestion(base, row.id, token);
  }
  return new Map((await listAll(base, token)).map((x) => [x.title, x]));
}

const tabId = () => crypto.randomUUID();
const KEYP = "seed-exam-";

async function takeAttempt(course, exam, who, plan) {
  const token = ctx.tokens[who];
  const tab = tabId();
  const base = `/courses/${course}/exams/${exam}/attempts`;
  const hdr = { "X-Exam-Tab": tab };
  const started = await callH("POST", base, { token, key: `${KEYP}start-${exam}-${who}`, headers: hdr });
  const attempt = started.body.attempt.id;
  await plan(started.body, { token, base: `${base}/${attempt}`, hdr });
  await callH("POST", `${base}/${attempt}/submit`, { token, key: `${KEYP}submit-${exam}-${who}`, headers: hdr });
}

/** như `call` nhưng có thêm header tuỳ ý (X-Exam-Tab). */
async function callH(method, route, { token, json, key, headers = {}, ok = [200, 201, 202, 204] }) {
  let renewedOnce = false;
  for (let attempt = 0; ; attempt++) {
    token = current(token);
    const h = { Accept: "application/json", Origin: ORIGIN, Authorization: `Bearer ${token}`, ...headers };
    if (key) h["Idempotency-Key"] = key.replace(/[^A-Za-z0-9._:-]/g, "-");
    if (json !== undefined) h["Content-Type"] = "application/json";
    const res = await fetch(API + route, { method, headers: h, body: json === undefined ? undefined : JSON.stringify(json), tls: { rejectUnauthorized: false } });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.status === 429 && attempt < 5) {
      await sleep(Math.min(20, Number(body?.retry_after ?? res.headers.get("Retry-After") ?? 2)) * 1000 + 200);
      continue;
    }
    if (res.status === 401 && body?.code === "TOKEN_EXPIRED" && !renewedOnce && (token = await renew(token))) { renewedOnce = true; continue; }
    if (!ok.includes(res.status)) throw new ApiFail(method, route, res.status, body);
    return { status: res.status, body };
  }
}

async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { for (let it = queue.shift(); it !== undefined; it = queue.shift()) await fn(it); }));
}

async function step10Exams() {
  step(10, "Ngân hàng câu hỏi, hai bài thi mẫu và lượt làm (lớp 761987)…");
  const course = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const bank = await seedBank(course, t);
  const exams = await listAll(`/courses/${course}/exams`, t);
  if (exams.some((x) => x.title === EXAM_MCQ_TITLE) && exams.some((x) => x.title === EXAM_CODE_TITLE)) {
    console.log("   Đã có hai bài thi mẫu, không tạo thêm.");
    return;
  }
  const idOf = (title) => bank.get(title).id;
  // bài trắc nghiệm: 10 câu, mỗi câu 1 điểm (thang 10) — `points` do hàm createExam đặt 5 cho bài code; ở đây ghi đè bằng items riêng
  const mcqItems = EXAM_MCQ.map((qi) => idOf(QUESTIONS[qi].title));
  const base = `/courses/${course}/exams`;
  const now = Date.now();
  const mcq = (await call("POST", base, { token: t, key: `seed-exam-${EXAM_MCQ_TITLE}`, json: { title: EXAM_MCQ_TITLE, instructions: "Bài kiểm tra mẫu: 10 câu trắc nghiệm.", duration_minutes: 2, multi_scoring: "PARTIAL", opens_at: new Date(now + 14_000).toISOString(), closes_at: new Date(now + 150_000).toISOString() } })).body;
  await call("PUT", `${base}/${mcq.id}/items`, { token: t, json: { items: mcqItems.map((id) => ({ question_id: id, points: "1" })), version: mcq.version } });
  await call("POST", `${base}/${mcq.id}/schedule`, { token: t, json: {}, ok: [200] });
  const code = (await call("POST", base, { token: t, key: `seed-exam-${EXAM_CODE_TITLE}`, json: { title: EXAM_CODE_TITLE, instructions: "Bài kiểm tra mẫu: hai bài lập trình.", duration_minutes: 2, multi_scoring: "PARTIAL", opens_at: new Date(now + 14_000).toISOString(), closes_at: new Date(now + 160_000).toISOString() } })).body;
  await call("PUT", `${base}/${code.id}/items`, { token: t, json: { items: CODE.map((p) => ({ question_id: idOf(`Bài code — ${p.title}`), points: "5" })), version: code.version } });
  await call("POST", `${base}/${code.id}/schedule`, { token: t, json: {}, ok: [200] });
  // chờ tới giờ mở
  const wait = new Date(now + 15_500) - Date.now();
  if (wait > 0) await sleep(wait);

  // 24 lượt trắc nghiệm theo mẫu cố định
  await pool(MCQ_STUDENTS, 6, (s) =>
    takeAttempt(course, mcq.id, s.who, async (start, { token, base: ab, hdr }) => {
      const answers = [];
      for (const a of mcqAnswers(s.id)) {
        const q = QUESTIONS[a.qi];
        const item = start.items.find((x) => x.stem === q.stem);
        if (!item || a.ans == null) continue;
        answers.push({ item_id: item.item_id, answer: q.type === "TRUE_FALSE" ? { value: a.ans.value } : { option_ids: a.ans.idx.map((i) => item.options.find((o) => o.body === q.options[i]).id) } });
      }
      await callH("PUT", `${ab}/answers`, { token, headers: hdr, json: { items: answers } });
    }),
  );
  // 6 lượt code
  await pool(CODE_ATTEMPTS, 6, (c) =>
    takeAttempt(course, code.id, c.who, async (start, { token, base: ab, hdr }) => {
      for (const [i, sol] of [c.gcd, c.words].entries()) {
        if (!sol) continue;
        const item = start.items.find((x) => x.stem.startsWith(CODE[i].stem.slice(0, 20)));
        await callH("POST", `${ab}/code/${item.item_id}/submit`, { token, headers: hdr, key: `${KEYP}code-${code.id}-${c.who}-${i}`, json: { language: "cpp17", source: SOLUTIONS[sol] } });
        await sleep(i === 0 ? 15_500 : 0); // khoảng chờ giữa hai lần nộp của một sinh viên (EXAM_SUBMIT_COOLDOWN 15 s)
      }
    }),
  );
  ctx.changed = true;
  console.log("   Đã nộp 24 lượt trắc nghiệm + 6 lượt code; bộ lập lịch sẽ đóng và công bố (≤ 3 phút).");
}


// ---- bước 20: Luyện đề (US-P9-12): ngân hàng đủ dùng, hàng chờ duyệt, một QUIZ, ≈ 40 lượt của 13 sinh viên -------------------------------------------
// Khoá tự nhiên: `title` của câu; mỗi lượt có Idempotency-Key cố định theo (sinh viên, số thứ tự) nên chạy lại không tạo lượt mới (và có thêm kiểm số lượt trước khi làm).
const P9_QUIZ_TITLE = "Quiz 01 — Hàm băm và chữ ký";
const P9_STUDENTS = ["sv.gioi", "sv.kha", "sv.nguyco", ...Array.from({ length: 10 }, (_, i) => sv(i + 4))];
const P9_STRENGTH = { "sv.gioi": 0.92, "sv.kha": 0.65, "sv.nguyco": 0.5 }; // còn lại 0,45–0,8 theo số thứ tự
const P9_WEAK = { "sv.kha": "An toàn ứng dụng web" }; // B sai nhiều chủ đề này: lịch sử + điểm yếu có dữ liệu để xem
const P9_TOPICS = ["Mật mã khối", "Hàm băm và chữ ký", "An toàn ứng dụng web", "Xác thực và phân quyền", "Mạng và tường lửa"];

function p9Body(q) {
  const body = { type: q.type, title: q.title, topic: q.topic, difficulty: q.difficulty, stem: q.stem, explanation: q.explanation ?? null };
  if (q.type === "TRUE_FALSE") body.value = q.value;
  else if (q.type === "SHORT") body.accepted = q.accepted;
  else if (q.type === "ESSAY") ({ modelAnswer: body.model_answer, rubric: body.rubric } = q);
  else {
    body.options = q.options.map((b) => ({ body: b }));
    body.correct = q.correct;
  }
  return body;
}

/** Tải tài liệu (nếu chưa có theo `title`) và chờ READY; trả id. `docs` là danh sách đã đọc của lớp. */
async function ensureDoc(course, token, docs, d) {
  let row = docs.find((x) => x.title === d.title);
  if (!row) {
    const job = await uploadDoc(course, token, d);
    if (job) await waitJob(job, token, `đọc tài liệu "${d.title}"`, 360_000);
    row = (await listAll(`/courses/${course}/documents`, token)).find((x) => x.title === d.title);
    ctx.changed = true;
  }
  if (row?.status !== "READY") throw new Error(`Tài liệu "${d.title}" chưa READY`);
  return row.id;
}

/**
 * Quiz 01 của Luyện đề (US-P9-12, P-10-2): tạo + lên lịch + 3 sinh viên làm, chạy NỀN ngay sau bước 10. Quiz mở sau ~14 s, đóng sau ~2 phút rồi bộ lập lịch công bố
 * trong lúc các bước 11–19 chạy; bước Luyện đề chỉ `await` kết quả (DEF-Q2-S4-01: trước đây bước cuối đứng chờ ~140 s cho Quiz).
 */
async function setupQuiz() {
  const course = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const base = `/courses/${course}/questions`;
  const have = new Map((await listAll(base, t)).map((x) => [x.title, x]));
  const bank = new Map();
  for (const q of P9_APPROVED.filter((x) => x.topic === "Hàm băm và chữ ký" && x.type === "MCQ_SINGLE").slice(0, 5)) { // chỉ 5 câu của Quiz; phần còn lại của ngân hàng ở bước Luyện đề
    const row = have.get(q.title) ?? (await call("POST", base, { token: t, key: `seed-p9-${q.title}`, json: p9Body(q) })).body;
    await approveQuestion(base, row.id, t);
    bank.set(q.title, row);
  }
  // QUIZ: bài thi tính điểm của PE (P-10-2): 5 câu chọn một của chủ đề Hàm băm và chữ ký. Mở sau ~14 s, đóng sau ~2 phút, 3 sinh viên làm; bộ lập lịch công bố (AC1: PUBLISHED).
  const exams = await listAll(`/courses/${course}/exams`, t);
  let quizTake = null;
  const oldQuiz = exams.find((x) => x.title === P9_QUIZ_TITLE);
  if (oldQuiz && ["SCHEDULED", "DRAFT"].includes(oldQuiz.status) && new Date(oldQuiz.opens_at) - Date.now() > 3_600_000) { // bản seed cũ (mở sau 7 ngày): dời lại để đi trọn tới PUBLISHED
    const now = Date.now();
    if (oldQuiz.status === "SCHEDULED") await call("POST", `/courses/${course}/exams/${oldQuiz.id}/unschedule`, { token: t, json: {}, ok: [200] });
    const cur = (await call("GET", `/courses/${course}/exams/${oldQuiz.id}`, { token: t })).body;
    await call("PUT", `/courses/${course}/exams/${oldQuiz.id}`, { token: t, json: { title: cur.title, instructions: cur.instructions ?? "", duration_minutes: 2, opens_at: new Date(now + 14_000).toISOString(), closes_at: new Date(now + 150_000).toISOString(), version: cur.version } });
    await call("POST", `/courses/${course}/exams/${oldQuiz.id}/schedule`, { token: t, json: {}, ok: [200] });
    quizTake = { id: oldQuiz.id, at: now + 15_500 };
  }
  if (!oldQuiz) {
    const ids = P9_APPROVED.filter((q) => q.topic === "Hàm băm và chữ ký" && q.type === "MCQ_SINGLE").slice(0, 5).map((q) => bank.get(q.title).id);
    const now = Date.now();
    const quiz = (await call("POST", `/courses/${course}/exams`, { token: t, key: `seed-p9-${P9_QUIZ_TITLE}`, json: { title: P9_QUIZ_TITLE, instructions: "Quiz tính điểm: 5 câu trắc nghiệm.", duration_minutes: 2, multi_scoring: "PARTIAL", opens_at: new Date(now + 14_000).toISOString(), closes_at: new Date(now + 150_000).toISOString() } })).body;
    await call("PUT", `/courses/${course}/exams/${quiz.id}/items`, { token: t, json: { items: ids.map((id) => ({ question_id: id, points: "2" })), version: quiz.version } });
    await call("POST", `/courses/${course}/exams/${quiz.id}/schedule`, { token: t, json: {}, ok: [200] });
    quizTake = { id: quiz.id, at: now + 15_500 };
  }

  if (quizTake) { // ba sinh viên làm Quiz (gioi đúng hết, kha sai câu 5, nguyco sai 3 câu), rồi bộ lập lịch đóng + công bố
    const wait = quizTake.at - Date.now();
    if (wait > 0) await sleep(wait);
    const quizQs = P9_APPROVED.filter((q) => q.topic === "Hàm băm và chữ ký" && q.type === "MCQ_SINGLE").slice(0, 5);
    for (const [who, wrong] of [["sv.gioi", 0], ["sv.kha", 1], ["sv.nguyco", 3]]) {
      await takeAttempt(course, quizTake.id, who, async (start, { token, base: ab, hdr }) => {
        const answers = [];
        for (const [n, q] of quizQs.entries()) {
          const item = start.items.find((x) => x.stem === q.stem);
          if (!item) continue;
          const good = new Set(q.correct.map((i) => q.options[i]));
          const pickOpts = n >= quizQs.length - wrong ? item.options.filter((o) => !good.has(o.body)).slice(0, 1) : item.options.filter((o) => good.has(o.body));
          answers.push({ item_id: item.item_id, answer: { option_ids: pickOpts.map((o) => o.id) } });
        }
        await callH("PUT", `${ab}/answers`, { token, headers: hdr, json: { items: answers } });
      });
    }
    ctx.changed = true;
  }
}

async function step19Practice() {
  step(20, "Luyện đề: ngân hàng, hàng chờ duyệt, Quiz và lượt luyện của 13 sinh viên (lớp 761987)…");
  const course = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const base = `/courses/${course}/questions`;
  const have = new Map((await listAll(base, t)).map((x) => [x.title, x]));
  for (const q of [...P9_APPROVED, ...P9_ESSAYS]) {
    const row = have.get(q.title) ?? (await call("POST", base, { token: t, key: `seed-p9-${q.title}`, json: p9Body(q) })).body;
    await approveQuestion(base, row.id, t);
  }
  for (const q of P9_PENDING) {
    const row = have.get(q.title) ?? (await call("POST", base, { token: t, key: `seed-p9-${q.title}`, json: p9Body(q) })).body;
    if (row.review_status === "DRAFT") await call("PUT", `${base}/${row.id}/review`, { token: t, json: { decision: "REQUEST", version: row.version } });
  }
  // lớp 761988: ngân hàng nhỏ riêng (US-P9-12 AC1), tên chủ đề và câu không trùng lớp 761987
  const c2Base = `/courses/${ctx.ids["761988"]}/questions`;
  const have2 = new Map((await listAll(c2Base, t)).map((x) => [x.title, x]));
  for (const q of P9_C2) {
    const row = have2.get(q.title) ?? (await call("POST", c2Base, { token: t, key: `seed-p9-c2-${q.title}`, json: p9Body(q) })).body;
    await approveQuestion(c2Base, row.id, t);
  }

  // câu GENERATED (từ bài giảng, provider giả bản ghi `practice-generate-seed`) và EXTRACTED (từ đề mẫu + bảng đáp án): đều có citations thật (AC1).
  const all = await listAll(base, t);
  const docsC1 = await listAll(`/courses/${course}/documents`, t);
  if (!all.some((x) => x.origin === "GENERATED")) {
    const lecture = docsC1.find((d) => d.title === "Network Security Threats");
    if (!lecture) throw new Error("Thiếu tài liệu 'Network Security Threats' (bước 11 chạy chưa?)");
    const job = (await call("POST", `${base}/generate`, { token: t, key: "seed-p9-generate", json: { document_ids: [lecture.id], topic: "Mạng máy tính cơ bản", difficulty: "MEDIUM", count: 5, types: ["MCQ_SINGLE"] } })).body.job_id;
    await waitJob(job, t, "sinh câu từ tài liệu", 180_000);
    const gen = (await listAll(base, t)).filter((x) => x.origin === "GENERATED");
    for (const g of gen.slice(0, 3)) await approveQuestion(base, g.id, t); // 3 câu đã duyệt (có citations), còn lại chờ duyệt
    ctx.changed = true;
  }
  if (!all.some((x) => x.origin === "EXTRACTED")) {
    const paper = await ensureDoc(course, t, docsC1, { abs: path.join(root, "seed", "practice", "de-mau-trac-nghiem.pdf"), title: "Đề mẫu luyện tập — Mạng máy tính", type: "EXAM_PAPER", week: 7 });
    const key = await ensureDoc(course, t, docsC1, { abs: path.join(root, "seed", "practice", "dap-an-mau.pdf"), title: "Đáp án đề mẫu luyện tập", type: "ANSWER_KEY", week: 7 });
    const job = (await call("POST", `${base}/extract`, { token: t, key: "seed-p9-extract", json: { document_id: paper, answer_key_document_id: key } })).body.job_id;
    await waitJob(job, t, "trích đề mẫu", 300_000);
    ctx.changed = true;
  }
  // câu → đáp án đúng, theo chữ (PE + Luyện đề), để chọn đúng / sai có chủ đích
  const truth = new Map();
  for (const q of [...QUESTIONS, ...P9_APPROVED, ...P9_ESSAYS]) truth.set(q.stem, q);
  const pick = (item, q, right, rnd) => {
    const opts = item.question.options;
    switch (q?.type ?? item.question.type) {
      case "TRUE_FALSE": return { value: right ? q.value : !q.value };
      case "SHORT": return { text: right ? q.accepted[0] : "không rõ" };
      case "ESSAY": return { text: "Kẻ tấn công chèn dữ liệu nhập độc hại; phòng chống bằng truy vấn tham số hoá và kiểm tra dữ liệu nhập. Chế độ CBC dùng IV nên khác ECB." };
      default: {
        const good = new Set(q.correct.map((i) => q.options[i]));
        const ok = opts.filter((o) => good.has(o.body)).map((o) => o.id);
        const bad = opts.filter((o) => !good.has(o.body)).map((o) => o.id);
        if (right) return { option_ids: ok };
        return { option_ids: [bad[Math.floor(rnd() * bad.length)] ?? ok[0]] };
      }
    }
  };
  async function runAttempt(who, n, body, { leave = 0 } = {}) {
    const token = ctx.tokens[who];
    const tab = tabId();
    const hdr = { "X-Practice-Tab": tab };
    const rnd = mulberry32(Number(process.env.SEED_RNG ?? 20261029) + n * 977 + [...who].reduce((a, c) => a + c.charCodeAt(0), 0));
    const idx = P9_STUDENTS.indexOf(who);
    const strength = P9_STRENGTH[who] ?? 0.45 + (idx % 8) * 0.05;
    const r = await callH("POST", `/courses/${course}/practice/start`, { token, key: `seed-p9-${who}-${n}`, headers: hdr, json: body, ok: [200, 201] });
    const att = r.body;
    if (att.status !== "IN_PROGRESS") return;
    const p = P9_WEAK[who] && att.topic === P9_WEAK[who] ? 0.2 : strength;
    for (const [i, item] of att.items.entries()) {
      if (i >= att.items.length - leave) break;
      const q = truth.get(item.question.stem);
      if (!q || item.answer) continue;
      const answer = pick(item, q, rnd() < p, rnd);
      await callH("PUT", `/courses/${course}/practice/attempts/${att.id}/answers/${item.id}`, { token, headers: hdr, json: att.mode === "MOCK" ? { answer, version: 0 } : { answer } });
    }
    if (leave === 0) await callH("POST", `/courses/${course}/practice/attempts/${att.id}/submit`, { token, key: `seed-p9-${who}-${n}-submit` });
  }

  const hist = (who) => call("GET", `/courses/${course}/practice/history?limit=1`, { token: ctx.tokens[who] }).then((r) => r.body.items.length);
  let attempts = 0;
  await pool(P9_STUDENTS, 4, async (who) => {
    if ((await hist(who)) > 0) return; // đã có lượt: không làm lại
    const topics = [P9_TOPICS[P9_STUDENTS.indexOf(who) % 5], P9_TOPICS[(P9_STUDENTS.indexOf(who) + 1) % 5], P9_WEAK[who] ?? P9_TOPICS[(P9_STUDENTS.indexOf(who) + 2) % 5]];
    for (const [n, topic] of topics.entries()) {
      await runAttempt(who, n, { mode: "TOPIC", topic, count: 5 + ((P9_STUDENTS.indexOf(who) + n) % 6) });
      attempts++;
    }
  });
  for (const who of ["sv.gioi", "sv.kha"]) { // hai bài thi thử (20 câu / 30 phút) đã nộp
    if ((await call("GET", `/courses/${course}/practice/history?limit=50`, { token: ctx.tokens[who] })).body.items.some((r) => r.mode === "MOCK")) continue;
    await runAttempt(who, 10, { mode: "MOCK", count: 20, duration_minutes: 30 });
    attempts++;
  }
  // một lượt đang dở (sv.nguyco dừng giữa chừng) để màn Luyện đề có "Lượt đang dở"
  if (!(await call("GET", `/courses/${course}/practice/overview`, { token: ctx.tokens["sv.nguyco"] })).body.in_progress.length) {
    await runAttempt("sv.nguyco", 20, { mode: "TOPIC", topic: "Xác thực và phân quyền", count: 8 }, { leave: 5 });
    attempts++;
  }
  if (attempts > 0) ctx.changed = true; // lần hai không tạo lượt nào ⇒ «Seed xong (không đổi)» (DEF-R5-20)
  console.log(`   Đã tạo ${attempts} lượt luyện mới (còn lại giữ nguyên nếu đã có).`);
  const until = Date.now() + 360_000; // Quiz phải PUBLISHED (câu của nó mới vào ngân hàng luyện đề)
  for (;;) {
    const q = (await listAll(`/courses/${course}/exams`, t)).find((x) => x.title === P9_QUIZ_TITLE);
    if (q?.status === "PUBLISHED") break;
    if (Date.now() > until) throw new Error("Quiz 01 chưa PUBLISHED sau 6 phút (worker chạy chưa?)");
    await sleep(3000);
  }
}

// ---- bước 11: tài liệu + lịch (US-P8-03 AC17) ------------------------------------------------------------------------------
// Khoá tự nhiên: `title` của tài liệu / sự kiện trong lớp. Đi qua presign → PUT thẳng kho tệp → complete → việc nền (docling thật).
const DOCS = [
  { file: "Mordern_Network_Security_Threats.pdf", title: "Network Security Threats", type: "LECTURE", week: 3 },
  { file: "QMB12ch6b.pdf", title: "Forecasting (QMB ch. 6b)", type: "LECTURE", week: 6 },
  { file: "Quyche.pdf", title: "Quy chế học vụ", type: "OTHER", category: "Quy chế trường", week: null }, // quy chế đào tạo của trường, KHÔNG phải công thức môn (proposals.md #2)
  { gen: EXAM_PAPER_LINES, title: "Đề tham khảo tuần 5", type: "EXAM_PAPER", week: 5, name: "de-tham-khao-tuan-5.pdf" },
  { gen: ANSWER_KEY_LINES, title: "Đáp án đề tham khảo tuần 5", type: "ANSWER_KEY", week: 5, name: "dap-an-tuan-5.pdf" },
];

// Khoá `complete` gắn `upload_id` (mỗi lần chạy một vé mới): gateway lưu cả phản hồi 4xx theo khoá, nên khoá cố định theo băm làm mọi lần chạy lại sau lỗi 4xx kẹt `IDEMPOTENCY_KEY_REUSED` (QC BUG-S8-SEED-1).
async function uploadDoc(course, token, d) {
  const bytes = d.gen ? miniPdf(d.gen) : readFileSync(d.abs ?? path.join(root, "seed", "documents", d.file));
  const sha = createHash("sha256").update(bytes).digest("hex");
  const filename = d.name ?? path.basename(d.abs ?? d.file);
  const pre = await call("POST", `/courses/${course}/uploads/presign`, { token, json: { purpose: "document", filename, mime_type: "application/pdf", size_bytes: bytes.length, sha256: sha } });
  const put = await fetch(pre.body.url, { method: pre.body.method, headers: pre.body.headers, body: bytes });
  if (!put.ok) throw new Error(`PUT tệp ${filename} → ${put.status}`);
  const json = { upload_id: pre.body.upload_id, title: d.title, type: d.type, ...(d.category ? { category: d.category } : {}), ...(d.week ? { week_no: d.week } : {}) };
  const done = await call("POST", `/courses/${course}/uploads/complete`, { token, json, key: `seed-doc-${pre.body.upload_id}`, ok: [200, 202, 409] });
  return done.status === 409 ? null : done.body.job_id;
}

async function step11DocsEvents() {
  step(11, "Tài liệu (docling thật) và sự kiện lịch…");
  const c1 = ctx.ids["761987"], c2 = ctx.ids["761988"];
  const t = ctx.tokens.teacher;
  const have = new Map((await listAll(`/courses/${c1}/documents`, t)).map((d) => [d.title, d]));
  const todo = DOCS.filter((d) => !have.has(d.title));
  await pool(todo, 1, async (d) => { // lần lượt: docling một luồng, nên đo được giây / trang từng tệp (`check-docs-seed.mjs timing`)
    const job = await uploadDoc(c1, t, d);
    ctx.changed = true;
    if (job) await waitJob(job, t, `đọc tài liệu "${d.title}"`, 360_000); // chờ ngay: updated_at − created_at của tài liệu = thời gian đọc thật (`check-docs-seed.mjs timing`)
  });
  const docs = await listAll(`/courses/${c1}/documents`, t);
  const notReady = DOCS.filter((d) => docs.find((x) => x.title === d.title)?.status !== "READY");
  if (notReady.length > 0) throw new Error(`Tài liệu chưa READY: ${notReady.map((d) => d.title).join(", ")} (docling chạy chưa? \`docker compose --profile ingest up\`)`);
  const shared = await listAll(`/courses/${c2}/documents`, t);
  if (!shared.some((d) => d.title === DOCS[0].title)) {
    await call("POST", `/courses/${c2}/share-from`, { token: t, json: { source_course_id: c1, what: ["documents"] }, key: "seed-share-docs-761987-761988" });
    ctx.changed = true;
  }
  const base = baseDate();
  for (const [code, list] of Object.entries(EVENTS)) {
    const course = ctx.ids[code];
    const t0 = Date.now(); // khoảng đúng 62 ngày (GET calendar từ chối > 62)
    const from = new Date(t0 - 86_400_000).toISOString();
    const to = new Date(t0 + 61 * 86_400_000).toISOString();
    const exist = new Set((await listAll(`/courses/${course}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, t)).map((e) => e.title));
    for (const e of list) {
      if (exist.has(e.title)) continue;
      const startsAt = new Date(`${addDays(base, e.days)}T${e.at}:00+07:00`).toISOString();
      await call("POST", `/courses/${course}/calendar/events`, { token: t, json: { type: e.type, title: e.title, starts_at: startsAt, location: e.location } });
      ctx.changed = true;
    }
  }
}

// ---- bước 12: ≈ 150 câu hỏi chat riêng (US-P3-08 AC1) ---------------------------------------------------------------------------
// Ghi thẳng bằng `gateway admin seed-chat` (BUG-S1): với provider giả mọi câu tự nhiên đều thiếu ngữ cảnh → luồng chat thật tự mở 126 ticket. Mỗi sinh viên của lớp 761987 một phiên (sv.gioi: 4 phiên, để "Tiếp tục học" có > 3 mục); chạy lại không thêm gì.
const uuidOf = (s) => {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const CHAT_ANSWER = "Mình tìm thấy phần liên quan trong tài liệu của lớp. Bạn xem lại bài giảng tương ứng để nắm đầy đủ.";
const CHAT_ANSWER_OUTSIDE = "Mình chưa tìm thấy nội dung này trong tài liệu của lớp.";

async function step12Chat() {
  step(12, "Lịch sử chat riêng của sinh viên lớp 761987 (≈ 150 câu, ghi thẳng, không tự mở ticket)…");
  const questions = chatQuestions(mulberry32(RNG_SEED ^ 0x5eed));
  // kế hoạch: sv.gioi 4 phiên (2+1+1+1 tin), mỗi người còn lại 1 phiên × 5 tin → 5 + 145 = 150.
  // Chủ đề D (10 câu) chỉ do ĐÚNG hai sinh viên hỏi (sv.nguyco, sv04: mỗi người 5 câu) — US-P10-07 AC2 «Ít người hỏi»; A, B do ≥ 3 sinh viên.
  const dOnly = questions.filter(isTopicD);
  const rest = questions.filter((x) => !isTopicD(x));
  const dAsk = new Set([roster1[2], roster1[3]]);
  const sessions = [];
  let q = 0;
  let d = 0;
  for (const k of roster1) {
    const mine = OUTSIDE_PLAN.flatMap((g) => g.who.filter((i) => roster1[i] === k).map(() => g.text)); // tin ngoài tài liệu của sinh viên này (P-11-31)
    (k === "sv.gioi" ? [2, 1, 1, 1] : [5]).forEach((quota, si) => {
      const turns = [];
      for (let m = 0; m < quota; m++) {
        const text = mine.length > 0 ? mine.shift() : dAsk.has(k) ? dOnly[d++] : rest[q++];
        const outside = OUTSIDE.some((o) => text.endsWith(o));
        turns.push({ key: `seed-chat-${k}-${si}-${m}`, q: text, a: outside ? CHAT_ANSWER_OUTSIDE : CHAT_ANSWER, outside });
      }
      sessions.push({ email: accounts.get(k).email, key: `seed-chat-session-${k}-${si}`, turns });
    });
  }
  const out = gatewayAdmin("seed-chat", ["--course", "761987", "--weeks", "10", "--plan", "-"], JSON.stringify({ sessions }));
  if (!/seed-chat: 0 tin/.test(out)) ctx.changed = true;
  // Quan sát AI (US-P10-07): ≥ 300 yêu cầu LLM mô phỏng / 7 ngày mỗi lớp (kèm bản prompt đã che); idempotent theo lớp.
  for (const code of ["761987", "761988"]) {
    if (!/seed-llm-audit: 0 dòng/.test(gatewayAdmin("seed-llm-audit", ["--course", code], ""))) ctx.changed = true;
  }
  // Lớp 761988 (US-P10-07 AC2): 40 câu hỏi lệch hẳn về chủ đề C (mạng máy tính), 20 sinh viên × 2 câu.
  const q2 = chatQuestionsLop2();
  const sessions2 = only2.slice(0, 20).map((k, i) => ({
    email: accounts.get(k).email,
    key: `seed-chat2-session-${k}`,
    turns: [0, 1].map((m) => ({ key: `seed-chat2-${k}-${m}`, q: q2[i * 2 + m], a: CHAT_ANSWER, outside: false })),
  }));
  const out2 = gatewayAdmin("seed-chat", ["--course", "761988", "--weeks", "3", "--plan", "-"], JSON.stringify({ sessions: sessions2 }));
  if (!/seed-chat: 0 tin/.test(out2)) ctx.changed = true;
  // Điểm thi hằng tuần (US-P10-06/07): 4 bài PUBLISHED quá khứ của lớp 761987, có sinh viên giảm điểm 3 bài liên tiếp; ghi thẳng DB, idempotent theo tiêu đề bài.
  if (!/seed-exam-history: 0 lượt/.test(gatewayAdmin("seed-exam-history", ["--course", "761987"], ""))) ctx.changed = true;
}

// ---- bước 13: thread lớp (12 + 3) với đủ trạng thái bài AI (US-P3-08 AC2) ---------------------------------------------------
async function waitThreadAI(course, tid, token) {
  const until = Date.now() + 120_000;
  for (;;) {
    const v = (await call("GET", `/courses/${course}/threads/${tid}`, { token })).body;
    const ai = v.posts.find((p) => p.kind === "AI");
    if (ai || v.thread.ai_state === "SKIPPED") return { thread: v.thread, ai };
    if (Date.now() > until) throw new Error(`AI chưa trả lời thread ${tid} sau 120 s (consumer ep:ingest / worker chạy chưa?)`);
    await sleep(1500);
  }
}

/** Tài liệu dự phòng khi tài liệu trong kế hoạch hết đoạn dùng được (chữ OCR khác nhau giữa các máy). */
const THREAD_FALLBACK_DOC = "Quy chế học vụ";

/** Chọn đoạn tài liệu làm thread (xem THREADS_1): đoạn đầu tiên có tiêu đề chưa dùng, trùng nguyên văn chuỗi đã nhúng (`threadCandidate`) và qua precheck PII của chính tác giả. */
async function threadFromChunk(course, docTitle, week, authorToken, token, taken) {
  const docs = await listAll(`/courses/${course}/documents`, token);
  for (const wanted of new Set([docTitle, THREAD_FALLBACK_DOC])) {
    const doc = docs.find((d) => d.title === wanted);
    if (!doc) throw new Error(`Không thấy tài liệu "${wanted}" ở lớp ${course}`);
    for (const c of await listAll(`/courses/${course}/documents/${doc.id}/chunks`, token)) {
      const th = threadCandidate(c);
      if (!th || taken.has(th.title)) continue;
      const pre = await call("POST", `/courses/${course}/threads/precheck`, { token: authorToken, json: th, ok: [200, 422] });
      if (pre.status === 200 && pre.body.allowed) return { ...th, week };
    }
  }
  throw new Error(`Tài liệu "${docTitle}" và "${THREAD_FALLBACK_DOC}" hết đoạn hợp lệ làm thread (trùng nguyên văn đoạn gốc, qua tường lửa PII, chưa dùng)`);
}

async function seedThreads(course, plan, token) {
  const have = new Map((await listAll(`/courses/${course}/threads`, token)).map((t) => [t.title, t]));
  const out = [];
  const taken = new Set();
  for (const th0 of plan) {
    const author = (await login(accounts.get(th0.k).email)).access_token;
    const th = { ...th0, ...(th0.doc ? await threadFromChunk(course, th0.doc, th0.week, author, token, taken) : {}) };
    taken.add(th.title);
    let row = have.get(th.title);
    if (!row) {
      // Tường lửa PII là luật, không phải lỗi của seed: kiểm trước và báo ĐÚNG thread nào, vì sao (chữ chung, không định danh, không "em … của em").
      const pre = await call("POST", `/courses/${course}/threads/precheck`, { token: author, json: { title: th.title, body: th.body }, ok: [200, 422] });
      if (pre.status !== 200 || !pre.body.allowed) throw new Error(`Thread mẫu "${th.title}" (${th.k}) bị tường lửa PII chặn: ${JSON.stringify(pre.body?.reasons ?? pre.body)} — đổi nội dung trong scripts/chat-seed-data.mjs thành câu hỏi chung`);
      const made = await call("POST", `/courses/${course}/threads`, { token: author, json: { title: th.title, body: th.body, week_no: th.week ?? null, tags: [] }, key: `seed-thread-${course}-${createHash("sha1").update(th.title + th.body).digest("hex").slice(0, 16)}` });
      row = made.body.thread;
      if (!made.replayed) ctx.changed = true; // thread ẩn / đã có nhưng không thấy trong danh sách: khoá Idempotency phát lại bản cũ, không phải thay đổi (DEF-R5-15)
    }
    out.push({ th, id: row.id });
  }
  return out;
}

async function step13Threads() {
  step(13, "Thread lớp 761987 (12) và 761988 (3), đủ trạng thái bài AI…");
  const t = ctx.tokens.teacher;
  const c1 = ctx.ids["761987"], c2 = ctx.ids["761988"];
  const made = [
    ...(await seedThreads(c1, THREADS_1, t)).map((m) => ({ ...m, code: "761987", course: c1 })),
    ...(await seedThreads(c2, THREADS_2, t)).map((m) => ({ ...m, code: "761988", course: c2 })),
  ];
  const warn = [];
  for (const { th, id, code, course } of made) {
    const { thread, ai } = await waitThreadAI(course, id, t);
    if (th.want === "skip") {
      if (thread.ai_state === "SKIPPED") console.log(`   Lớp ${code}, "${th.title}": cố ý để AI bỏ qua (câu ngoài tài liệu)`);
      else warn.push(`lớp ${code}, "${th.title}" đáng lẽ AI bỏ qua nhưng đã trả lời`);
      continue;
    }
    if (!ai) {
      warn.push(`lớp ${code}, "${th.title}": AI bỏ qua NGOÀI Ý ĐỒ (${thread.ai_state})${th.want ? `, không áp được quyết định ${th.want}` : ""}`);
      continue;
    }
    if (ai.verification_state !== "PENDING" || !th.want || th.want === "pending") continue; // đã quyết ở lần chạy trước, hoặc để chờ
    const base = `/courses/${course}/posts/${ai.id}`;
    if (th.want === "verify") await call("POST", `${base}/verify`, { token: t });
    if (th.want === "correct") await call("PUT", `${base}/correct`, { token: t, json: { body: `${ai.body}\n\nBổ sung của giảng viên: xem lại tài liệu tuần ${th.week}.`, version: ai.version } });
    if (th.want === "reject") await call("POST", `${base}/reject`, { token: t });
    ctx.changed = true;
  }
  for (const w of warn) console.log(`   CẢNH BÁO seed thread: ${w}`);
}

// ---- bước 14–17: CRM, thời gian học, ticket, kiểm duyệt (US-S7-SEED) ---------------------------------------------------------
/** Chạy `gateway admin <lệnh con> …` (chỉ APP_ENV local / dev / test). SEED_ADMIN_CMD dạng "… admin create" → bỏ `create` để dùng làm tiền tố. */
function gatewayAdmin(sub, args, input = "") {
  const cmd = process.env.SEED_ADMIN_CMD;
  const prefix = cmd ? cmd.replace(/\s+create\s*$/, "") : `docker compose --env-file .env.local -f docker-compose.local.yml -p ${process.env.COMPOSE_PROJECT_NAME || "edupilot"} exec -T gateway /gateway admin`;
  const run = spawnSync("sh", ["-c", `${prefix} ${sub} ${args.map((a) => JSON.stringify(a)).join(" ")}`], { cwd: root, input, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`gateway admin ${sub} lỗi (mã ${run.status}): ${mask(run.stderr || run.error?.message || "")}`);
  const out = run.stdout.trim();
  vlog(sub, "→", out);
  return out;
}

async function step14Attendance() {
  step(14, "Điểm danh buổi 1–9 và phát biểu lớp 761987 (270 dòng, kế hoạch theo SEED_RNG)…");
  const c1 = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const plan = crmPlan(RNG_SEED);
  const sessions = (await listAll(`/courses/${c1}/sessions`, t)).sort((a, b) => a.session_no - b.session_no);
  for (let n = 1; n <= plan.sessions; n++) {
    const s = sessions.find((x) => x.session_no === n);
    if (!s) throw new Error(`Lớp 761987 thiếu buổi ${n}`);
    const records = ROSTER1.map((k) => ({ student_id: userId(k), status: plan.attendance[k][n - 1] }));
    const r = await call("PUT", `/courses/${c1}/sessions/${s.id}/attendance`, { token: t, json: { records, complete: true } });
    if (!r.body.done_at) throw new Error(`Buổi ${n} chưa hoàn tất điểm danh`);
  }
  for (const k of ROSTER1) {
    for (let i = 0; i < plan.speak[k]; i++) {
      const s = sessions.find((x) => x.session_no === (i % 9) + 1);
      await call("POST", `/courses/${c1}/participation`, { token: t, json: { student_id: userId(k), type: "SPEAK", session_id: s.id, client_event_id: uuidOf(`seed-speak-${k}-${i}`) } });
    }
  }
}

// ---- bước 15: quy chế môn, công thức điểm, điểm lớp 761987 (US-S8-SEED) -----------------------------------------------------
// Chỉ HTTP API thật, bằng đúng vai: tải quy chế (TEACHER) → `extract` (provider giả đọc bản ghi seed/demo/fake_llm.json) → nối item "weekly" với bài thi → `confirm` (TEACHER) → nhập XLSX → công bố hai cột.
// Khoá nghiệp vụ: `title` của tài liệu; Idempotency-Key cố định cho extract / confirm / nhập. Sổ KHÔNG được chốt (để demo `Chốt điểm`). Lớp 761988: không quy chế.
const POLICY_TITLE = "Quy chế học phần";
const POLICY_FILE = path.join(root, "seed", "demo", "quy-che-lop1.pdf");

async function pollExamsPublished(course, t) {
  const until = Date.now() + 360_000;
  for (;;) {
    const ex = (await listAll(`/courses/${course}/exams`, t)).filter((e) => [EXAM_MCQ_TITLE, EXAM_CODE_TITLE].includes(e.title));
    if (ex.length === 2 && ex.every((e) => e.status === "PUBLISHED")) return ex;
    if (Date.now() > until) throw new Error("Hai bài thi mẫu chưa PUBLISHED sau 6 phút (worker chạy chưa? điểm bài thi tuần 9 là đầu vào của sổ điểm)");
    await sleep(3000);
  }
}

async function importColumn(course, t, itemId, label, bytes) {
  const sha = createHash("sha256").update(bytes).digest("hex");
  const pre = await call("POST", `/courses/${course}/uploads/presign`, { token: t, json: { purpose: "grade_import", filename: `${label}.xlsx`, mime_type: XLSX_MIME, size_bytes: bytes.length, sha256: sha } });
  const put = await fetch(pre.body.url, { method: pre.body.method, headers: pre.body.headers, body: bytes });
  if (!put.ok) throw new Error(`PUT tệp ${label}.xlsx → ${put.status}`);
  const body = { upload_id: pre.body.upload_id, item_id: itemId, mapping: { header_row: 1, student_code_col: "A", score_col: "C" }, skip_errors: false };
  const prev = await call("POST", `/courses/${course}/grade-entries/import`, { token: t, json: { ...body, mode: "preview" } });
  if (prev.body.errors.length > 0) throw new Error(`Tệp ${label}: ${prev.body.errors.length} dòng lỗi (MSSV khớp theo dòng ROSTER, #20)`);
  if (prev.body.rows_ok > 0 && prev.body.unchanged === prev.body.rows_ok) return; // chạy lại: không còn gì đổi → không ghi (khoá ghi nhập gắn với upload_id nên không phát lại được)
  const done = await call("POST", `/courses/${course}/grade-entries/import`, { token: t, json: { ...body, mode: "commit" }, key: `seed-import-${label}-${pre.body.upload_id}` }); // khoá theo upload_id: chạy lại sau khi dữ liệu bị sửa là tệp mới, thân khác → không đụng IDEMPOTENCY_KEY_REUSED
  vlog("nhập", label, `ghi ${done.body.written}`);
  if (done.body.written > 0) ctx.changed = true;
}

async function step15Gradebook() {
  step(15, "Quy chế môn, công thức điểm (extract → confirm), nhập điểm giữa kỳ / cuối kỳ lớp 761987…");
  const c1 = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const status = async () => (await call("GET", `/courses/${c1}/grade-scheme/status`, { token: t })).body.state;
  if ((await status()) === "NO_POLICY") { // chưa có COURSE_POLICY → tải bản quy chế lớp 1
    const job = await uploadDoc(c1, t, { abs: POLICY_FILE, title: POLICY_TITLE, type: "COURSE_POLICY", week: null });
    ctx.changed = true;
    if (job) await waitJob(job, t, `đọc quy chế "${POLICY_TITLE}"`, 360_000);
  }
  const mcq = (await pollExamsPublished(c1, t)).find((e) => e.title === EXAM_MCQ_TITLE);
  if ((await status()) !== "CONFIRMED") {
    const doc = (await listAll(`/courses/${c1}/documents`, t)).find((d) => d.title === POLICY_TITLE);
    if (doc?.status !== "READY") throw new Error(`Quy chế chưa READY (${doc?.status})`);
    for (let n = 0; ; n++) { // khoá cố định theo tài liệu + lần thử: chạy lại sau lỗi không phát lại việc đã hỏng, quá 3 lần thì dừng
      const ex = await call("POST", `/courses/${c1}/grade-scheme/extract`, { token: t, json: { document_id: doc.id }, key: `seed-extract-761987-${doc.id.slice(0, 8)}-${n}` });
      try {
        await waitJob(ex.body.job_id, t, "trích công thức lớp 761987", 120_000);
        break;
      } catch (e) {
        if (n >= 2) throw e;
      }
    }
    const draft = (await call("GET", `/courses/${c1}/grade-scheme`, { token: t })).body.draft;
    if (draft.unclear_items.length > 0) throw new Error(`Bản nháp lớp 761987 còn ${draft.unclear_items.length} mục chưa rõ (bản ghi fake_llm.json hoặc quy chế sai?)`);
    const put = {
      version: draft.version,
      components: draft.components.map((c) => ({ key: c.key, name: c.name, grp: c.grp, weight: c.weight, items: c.items.map((i) => (c.key === "weekly" ? { ...i, source: "EXAM", exam_id: mcq.id } : i)) })),
      rules: draft.rules.map((r) => ({ kind: r.kind, applicable: r.applicable, params: r.params })),
    };
    const saved = await call("PUT", `/courses/${c1}/grade-scheme`, { token: t, json: put });
    await call("POST", `/courses/${c1}/grade-scheme/confirm`, { token: t, json: { version: saved.body.version ?? draft.version + 1 }, key: `seed-confirm-761987-${doc.id.slice(0, 8)}` });
    ctx.changed = true;
  }
  const codeOf = (account) => accounts.get(account)?.code ?? (() => { throw new Error(`Tài khoản ${account} không có trong danh sách seed`); })();
  const gb = (await call("GET", `/courses/${c1}/gradebook?limit=1`, { token: t })).body;
  const itemId = (key) => gb.columns.find((c) => c.component_key === key)?.item_id;
  for (const [key, col, label, title] of [["midterm", "midterm", "giua-ky", "Điểm giữa kỳ"], ["final", "final_exam", "cuoi-ky", "Điểm cuối kỳ"]]) {
    await importColumn(c1, t, itemId(key), label, lop1Column(col, title, codeOf));
    await call("POST", `/courses/${c1}/grade-items/${itemId(key)}/publish`, { token: t, json: { published: true }, ok: [200, 204] });
  }
  // tệp lỗi cố ý: chỉ xem trước, KHÔNG ghi (AC2)
  const bad = lop1Faulty(codeOf);
  const pre = await call("POST", `/courses/${c1}/uploads/presign`, { token: t, json: { purpose: "grade_import", filename: "loi.xlsx", mime_type: XLSX_MIME, size_bytes: bad.length, sha256: createHash("sha256").update(bad).digest("hex") } });
  await fetch(pre.body.url, { method: pre.body.method, headers: pre.body.headers, body: bad });
  const out = await call("POST", `/courses/${c1}/grade-entries/import`, { token: t, json: { upload_id: pre.body.upload_id, item_id: itemId("midterm"), mode: "preview", mapping: { header_row: 1, student_code_col: "A", score_col: "C" } } });
  if (out.body.errors.length < 4) throw new Error(`Tệp lỗi cố ý chỉ báo ${out.body.errors.length} dòng lỗi`);
}

async function step15StudyTimeRisk() {
  step(16, "Thời gian học 10 tuần (lớp 761988: 3 tuần), rải hoạt động, tính at-risk…");
  // `--now` theo buổi neo của từng lớp (buổi 10 / buổi 4 = «hôm nay» lúc seed đầu): chạy lại sang ngày khác không làm lệch tuần (P-11-48, scripts/seed-clock.mjs)
  const nowFor = async (code, anchorNo) => {
    const items = await listAll(`/courses/${ctx.ids[code]}/sessions`, ctx.tokens.teacher);
    const s = items.find((x) => x.session_no === anchorNo);
    return s ? ["--now", anchorNowIso(s.starts_at, Date.now())] : [];
  };
  const n1 = await nowFor("761987", 10), n2 = await nowFor("761988", 4);
  const profile = readFileSync(path.join(root, "seed", "study_profile.json"), "utf8");
  vlog(gatewayAdmin("seed-study-time", ["--course", "761987", "--weeks", "10", "--profile", "-", ...n1], profile));
  vlog(gatewayAdmin("seed-study-time", ["--course", "761988", "--weeks", "3", "--profile", "-", ...n2], profile));
  vlog(gatewayAdmin("seed-age", ["--course", "761987", "--activity", "--weeks", "10", ...n1]));
  // hoạt động tuần 8 / 9 của sinh viên có điểm quá trình thấp, đúng cột `activity_week9` / `activity_week8` của seed/expected_risk.csv (US-P6-09 AC8)
  const want = readFileSync(path.join(root, "seed", "expected_risk.csv"), "utf8").trim().split("\n").slice(1).map((l) => l.split(",")).filter((c) => c[4] !== "").map((c) => ({ student_code: accounts.get(c[0]).code, week9: c[4], week8: c[5] }));
  vlog(gatewayAdmin("seed-activity", ["--course", "761987", "--plan", "-", ...n1], JSON.stringify(want)));
  const out = gatewayAdmin("crm-risk-run", ["--course", "761987", ...n1]);
  if (!/AT_RISK 1, WATCH 3/.test(out)) throw new Error(`crm-risk-run lớp 761987 không ra "AT_RISK 1, WATCH 3": ${out}`);
  if (!/AT_RISK 0/.test(gatewayAdmin("crm-risk-run", ["--course", "761988", ...n2]))) throw new Error("Lớp 761988 không được có AT_RISK");
}

const TICKET_STUDENTS = [["sv14", "open"], ["sv15", "overdue"], ["sv16", "claimed"], ["sv17", "answered"], ["sv18", "closed"]];
const TICKET_ANSWER = "Bạn xem lại mục 'nộp bài muộn' trong quy chế học phần: mỗi ngày nộp muộn bị trừ 0,5 điểm.";

async function step16Tickets() {
  step(17, "Ticket đủ trạng thái lớp 761987 (qua chat + escalate + trả lời thật)…");
  const c1 = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  for (const [k, want] of TICKET_STUDENTS) {
    const token = ctx.tokens[k];
    const sess = (await listAll(`/chat/sessions?course_id=${c1}`, token)).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    if (!sess) throw new Error(`${k} chưa có phiên chat (bước 12?)`);
    // tin mới nhất có thể chuyển hoặc đã có ticket (chạy lại: tin mới nhất là STAFF_ANSWER, không chuyển được nhưng mang đúng ticket đó)
    const msg = (await listAll(`/chat/sessions/${sess.id}/messages`, token)).find((m) => m.role === "ASSISTANT" && (m.can_escalate || m.ticket));
    if (!msg) throw new Error(`${k} chưa có câu trả lời nào của trợ lý để chuyển giảng viên`);
    let tk = msg.ticket ?? (await call("POST", `/chat/messages/${msg.id}/escalate`, { token, json: {} })).body.ticket;
    const rank = { OPEN: 0, CLAIMED: 1, ANSWERED: 2, CLOSED: 3 };
    const goal = { open: 0, overdue: 0, claimed: 1, answered: 2, closed: 3 }[want];
    if (rank[tk.status] < 1 && goal >= 1) tk = (await call("POST", `/courses/${c1}/tickets/${tk.id}/claim`, { token: t, json: {} })).body.ticket;
    if (rank[tk.status] < 2 && goal >= 2) tk = (await call("POST", `/courses/${c1}/tickets/${tk.id}/answer`, { token: t, json: { body: TICKET_ANSWER }, key: `seed-ticket-answer-${k}` })).body.ticket;
    if (want === "answered") await call("POST", `/courses/${c1}/tickets/${tk.id}/knowledge`, { token: t, json: { question: "Nộp bài muộn bị trừ điểm thế nào?", answer: TICKET_ANSWER }, ok: [200, 201, 409] });
    if (rank[tk.status] < 3 && goal >= 3) tk = (await call("POST", `/chat/tickets/${tk.id}/confirm`, { token })).body.ticket;
    // ca "quá hạn": lùi created_at VÀ waiting_since (chỉ lần đầu: ticket mới tạo trong 2 giờ gần đây)
    if (want === "overdue" && Date.now() - Date.parse(tk.created_at) < 2 * 3600_000) vlog(gatewayAdmin("seed-age", ["--course", "761987", "--tickets", "--ticket", tk.id, "--hours", "192"]));
  }
}

async function step17Moderation() {
  step(18, "Kiểm duyệt Threads lớp 761987: 2 báo cáo, 1 thread tự ẩn, 1 bình luận bị ẩn, 1 thread ghim…");
  const c1 = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  if ((await listAll(`/courses/${c1}/moderation/queue`, t)).length >= 2) return; // chạy lại: thread đã tự ẩn (3 báo cáo) trả 404 cho báo cáo thứ tư
  const threads = (await listAll(`/courses/${c1}/threads`, t)).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (threads.length < 4) throw new Error("Lớp 761987 cần ≥ 4 thread (bước 13)");
  const report = async (tid, who) => {
    for (const k of who) await call("POST", `/courses/${c1}/threads/${tid}/report`, { token: ctx.tokens[k], json: { reason: "OFF_TOPIC" }, ok: [200, 201, 409] });
  };
  await report(threads[3].id, ["sv20", "sv21"]); // 2 báo cáo OPEN (chưa tới ngưỡng tự ẩn 3)
  await report(threads[2].id, ["sv22", "sv23", "sv24"]); // 3 người khác nhau → tự ẩn chờ duyệt
  await call("POST", `/courses/${c1}/threads/${threads[0].id}/pin`, { token: t, ok: [200, 204, 409] });
  const comment = (await call("POST", `/courses/${c1}/threads/${threads[1].id}/posts`, { token: ctx.tokens.sv25, json: { body: "Câu này lạc đề, mình bình luận để thử kiểm duyệt." }, key: "seed-moderation-comment" })).body;
  await call("POST", `/courses/${c1}/posts/${comment.id}/hide`, { token: t, json: { reason: "Lạc đề, không liên quan môn học", version: comment.version }, ok: [200, 409] });
  const q = await listAll(`/courses/${c1}/moderation/queue`, t);
  if (q.length < 2) throw new Error(`Hàng đợi kiểm duyệt chỉ có ${q.length} mục (cần ≥ 2)`);
}

// ---- bước 18: Bài tập 03 / 04, thư IMAP thử, thẻ Teams (US-S9-SEED) ------------------------------------------------------
// Chỉ HTTP API thật + cmd/mock-imap (`POST /__mock/append`). Hạn BT03 = bây giờ + DUE_AHEAD_S: sinh viên "đúng hạn" nộp trước hạn, thư IMAP mang INTERNALDATE = hạn + giờ so với hạn trong seed-plan.csv,
// riêng Sinh viên B nộp SAU hạn (chờ tới hạn rồi nộp: muộn 1 ngày theo luật làm tròn lên). Không chạy chấm (để demo `Chấm tất cả`).
const MOCK_IMAP = setting("MOCK_IMAP_URL", `http://localhost:${process.env.EP_PORT_MOCK_IMAP || 8091}`).replace(/\/$/, "");
const MOCK_GRAPH = setting("MOCK_GRAPH_URL", `http://localhost:${process.env.EP_PORT_MOCK_GRAPH || 8090}`).replace(/\/$/, "");
const DUE_AHEAD_S = 75;
// P-11-13: mô tả bài tập ghi «Hạn nộp 23:59» ⇒ hạn BT04 đặt đúng 23:59:00 giờ Việt Nam (+07) của ngày đó. BT03 cần hạn ngắn lúc nộp bài thử rồi được `seed-age` lùi về 23:59 (+07).
const at2359 = (d) => new Date(`${new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10)}T23:59:00+07:00`);
const BT03 = "BT03", BT04 = "BT04";
const IMAP_USER = "nop@edupilot.test";

async function waitService(name, url) {
  const until = Date.now() + 60_000;
  for (;;) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return;
    } catch {
      /* chưa lên */
    }
    if (Date.now() > until) throw new Error(`Dịch vụ ${name} chưa sẵn sàng sau 60 s (${url}); bật lại (compose local) rồi chạy seed tiếp`);
    await sleep(2000);
  }
}

async function putBlob(pre, bytes) {
  const headers = { ...pre.headers };
  delete headers["Content-Length"];
  const put = await fetch(pre.url, { method: pre.method, headers, body: bytes });
  if (!put.ok) throw new Error(`PUT tệp bài nộp → ${put.status}`);
}

async function ensureAssignment(c1, t, body, key) {
  const have = (await listAll(`/courses/${c1}/assignments`, t)).find((a) => a.submission_code === body.submission_code);
  let a = have;
  if (!a) {
    a = (await call("POST", `/courses/${c1}/assignments`, { token: t, json: body, key })).body;
    ctx.changed = true;
  }
  if (!a.published_at) {
    await call("POST", `/courses/${c1}/assignments/${a.id}/publish`, { token: t, key: `seed-publish-${body.submission_code}` });
    ctx.changed = true;
    a = (await call("GET", `/courses/${c1}/assignments/${a.id}`, { token: t })).body;
  }
  return a;
}

async function submitInApp(c1, asg, account, text, name, version) {
  const email = accounts.get(account).email;
  const st = (await login(email))?.access_token;
  if (!st) throw new Error(`Không đăng nhập được ${account}`);
  const tt = ctx.tokens.teacher;
  const have = (await call("GET", `/courses/${c1}/assignments/${asg.id}/versions?student_id=${ids.get(account)}`, { token: tt })).body.versions;
  if (have >= version) return;
  const bytes = Buffer.from(text, "utf8");
  const pre = await call("POST", `/courses/${c1}/assignments/${asg.id}/submit/presign`, { token: st, json: { filename: name, size_bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") } });
  await putBlob(pre.body, bytes);
  await call("POST", `/courses/${c1}/assignments/${asg.id}/submit`, { token: st, json: { upload_id: pre.body.upload_id }, key: `seed-sub-${BT03}-${account}-v${version}` });
  ctx.changed = true;
}

async function appendMail(m) {
  const r = await fetch(`${MOCK_IMAP}/__mock/append`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m) });
  if (!r.ok) throw new Error(`mock-imap append → ${r.status} ${await r.text()}`);
  return (await r.json()).created;
}

async function step18Assignments() {
  step(19, "Bài tập 03 / 04 lớp 761987: 26 bài nộp (app, ZIP, thư IMAP thử), thẻ IMAP + Teams…");
  await waitService("mock-imap", `${MOCK_IMAP}/__mock/health`);
  await waitService("mock-graph", `${MOCK_GRAPH}/__mock/requests`);
  const c1 = ctx.ids["761987"];
  const t = ctx.tokens.teacher;
  const plan = loadPlan(root);
  const meta = teamsMeta(root);
  // thẻ tích hợp (ADMIN): IMAP trỏ mock-imap, Teams trỏ mock-graph; có rồi thì giữ
  const cfg = async (kind, body) => {
    const cur = (await call("GET", `/courses/${c1}/integrations/${kind}`, { token: ctx.tokens.admin })).body;
    if (cur.configured && cur.enabled) return;
    await call("PUT", `/courses/${c1}/integrations/${kind}`, { token: ctx.tokens.admin, json: { ...body, enabled: true, version: cur.version ?? 0 } });
    ctx.changed = true;
  };
  await cfg("imap", { host: "mock-imap", port: 1143, security: "NONE", username: IMAP_USER, password: setting("MOCK_IMAP_PASSWORD", "mock-imap-password"), mailbox: "INBOX", poll_seconds: 60 });
  await cfg("teams", { tenant_id: meta.tenant_id, client_id: meta.client_id, client_secret: meta.client_secret });

  const base = createBody(root);
  const existing = (await listAll(`/courses/${c1}/assignments`, t)).find((a) => a.submission_code === BT03);
  const dueAt = existing ? new Date(existing.due_at) : new Date(Date.now() + DUE_AHEAD_S * 1000);
  const asg = await ensureAssignment(c1, t, { ...base, due_at: dueAt.toISOString(), channels: ["IN_APP", "UPLOAD", "IMAP"] }, `seed-create-${BT03}`);
  await ensureAssignment(c1, t, { ...base, title: TEAMS_TITLE_04, submission_code: BT04, channels: ["IN_APP", "TEAMS"], teams_class_id: meta.class_id, teams_assignment_id: meta.assignment_id, due_at: at2359(new Date(dueAt.getTime() + 7 * 86400_000)).toISOString() }, `seed-create-${BT04}`);
  const due = new Date(asg.due_at);

  // 1) trong app, đúng hạn (trừ Sinh viên B, nộp sau hạn)
  const inApp = plan.filter((r) => r.channel === "IN_APP");
  for (const r of inApp.filter((x) => x.account !== "sv.kha")) {
    if (r.sample2) await submitInApp(c1, asg, r.account, sampleText(root, r.sample1).text, "bai-tap-03.md", 1);
    await submitInApp(c1, asg, r.account, sampleText(root, r.sample2 || r.sample1).text, "bai-tap-03.md", r.sample2 ? 2 : 1);
  }
  // 2) ZIP của giảng viên (UPLOAD): tên tệp chứa MSSV; sv30 không có MSSV trong tên
  const ups = plan.filter((r) => r.channel === "UPLOAD");
  const entries = ups.map((r) => [r.account === "sv30" ? "bai-lam-khong-ten.md" : `${accounts.get(r.account).code}_bai-tap-03.md`, sampleText(root, r.sample1).text]);
  const zbytes = zip(entries);
  const zpre = await call("POST", `/courses/${c1}/uploads/presign`, { token: t, json: { purpose: "submission_upload", filename: "bai-tap-03.zip", mime_type: "application/zip", size_bytes: zbytes.length, sha256: createHash("sha256").update(zbytes).digest("hex") } });
  await putBlob(zpre.body, zbytes);
  const up = await call("POST", `/courses/${c1}/assignments/${asg.id}/submissions/upload`, { token: t, json: { upload_id: zpre.body.upload_id }, key: `seed-zip-${BT03}-${zpre.body.upload_id}` }); // mỗi lần chạy một vé tải lên mới → khoá mới; chạy lại không tạo đôi vì nhập ZIP bỏ qua tệp trùng băm (deduped)
  if (up.status === 202) await waitJob(up.body.job_id, t, "nhập ZIP Bài tập 03", 120_000);
  // 3) thư IMAP thử: đúng mẫu `[BT03] MSSV` (người gửi = email của sinh viên, máy chủ thư xác thực), 1 thư sai mẫu (sv29), 1 thư email lạ
  const at = (h) => new Date(due.getTime() + h * 3600_000).toISOString();
  const att = (name, text) => [{ name, base64: Buffer.from(text, "utf8").toString("base64"), content_type: "text/markdown" }];
  let appended = 0;
  for (const r of plan.filter((x) => x.channel === "IMAP" && x.account !== "(ngoài lớp)")) {
    const s = sampleText(root, r.sample1);
    const m = r.account === "sv29"
      ? { ...PERSONAL_MAIL(r.account), internal_date: at(r.hours), attachments: att("bai-tap-03.md", s.text) }
      : { from: accounts.get(r.account).email, subject: `[${BT03}] ${accounts.get(r.account).code}`, message_id: `seed-bt03-${r.account}@edupilot.test`, internal_date: at(r.hours), attachments: att("bai-tap-03.md", s.text) };
    if (await appendMail(m)) appended++;
  }
  const fx = FOREIGN_MAIL;
  if (await appendMail({ from: fx.from, subject: fx.subject, message_id: fx.message_id, internal_date: at(fx.hours), attachments: att("bai-tap-03.md", sampleText(root, fx.sample).text) })) appended++;
  if (appended > 0) {
    ctx.changed = true;
    for (let n = 0; ; n++) { // đồng bộ ngay; giới hạn tần suất thì chờ rồi thử lại
      const r = await call("POST", `/courses/${c1}/integrations/imap/sync-now`, { token: t, key: `seed-imap-sync-${asg.id.slice(0, 8)}-${n}`, ok: [200, 202, 429] });
      if (r.status === 429) { await sleep(Math.min(70, Number(r.body?.retry_after ?? 30)) * 1000); continue; }
      await waitJob(r.body.job_id, t, "đồng bộ thư IMAP", 180_000);
      break;
    }
  }
  // 4) Sinh viên B: nộp sau hạn
  const wait = due.getTime() - Date.now() + 2000;
  const b = plan.find((x) => x.account === "sv.kha");
  if (wait > 0 && (await call("GET", `/courses/${c1}/assignments/${asg.id}/versions?student_id=${ids.get("sv.kha")}`, { token: t })).body.versions < 1) {
    vlog("chờ tới hạn BT03", Math.ceil(wait / 1000), "s");
    await sleep(wait);
  }
  await submitInApp(c1, asg, "sv.kha", sampleText(root, b.sample1).text, "bai-tap-03.md", 1);
  // 5) đưa cả bộ về quá khứ nguyên khoảng cách tương đối: "hạn đã qua", cửa nộp muộn (2 ngày) cũng đã đóng → sinh viên không nộp là 0 theo MISSING_SCORE khi gắn item (US-S9-SEED AC4). Chạy lại không lùi thêm.
  vlog(gatewayAdmin("seed-age", ["--course", "761987", "--assignment", BT03, "--hours", "96"]));
}

// ---- decision model (US-DM-08 AC1) -----------------------------------------------------------------------------------
// Provider `decision-fake` và ba hàng `decision_gates` (tắt, ngưỡng mặc định) có sẵn từ migration. SEED_DECISION_DEMO=1 bật cả ba cổng toàn hệ thống và cho lớp 761987
// (dùng để demo / E2E). Bằng API thật của ADMIN; kiểm trạng thái trước nên chạy lại không đổi gì.
async function stepDecisionDemo() {
  if (setting("SEED_DECISION_DEMO", "") !== "1") return;
  console.log("[+] Decision demo: bật ba cổng quyết định nhanh cho lớp 761987 (provider giả)…");
  const token = ctx.tokens.admin;
  const c1 = ctx.ids["761987"];
  const ov = (await call("GET", "/admin/llm/decision", { token })).body;
  for (const g of ov.gates) {
    if (!g.enabled) {
      await call("PUT", `/admin/llm/decision/gates/${g.gate}`, { token, json: { enabled: true, version: g.version } });
      ctx.changed = true;
    }
    const cur = (await call("GET", `/courses/${c1}/decision-gates`, { token })).body.items.find((x) => x.gate === g.gate);
    if (!cur.enabled) {
      await call("PUT", `/courses/${c1}/decision-gates/${g.gate}`, { token, json: { enabled: true, version: cur.version } });
      ctx.changed = true;
    }
  }
}

// ---- «Học từ lần sửa» (FEAT-grading-guidance, 10.6 L6) ----------------------------------------------------------------
// SEED_GUIDANCE_DEMO=1: bật cờ GRADING_GUIDANCE cho lớp 761987 (PUBLISH ngay), đưa 8 kết quả ĐÃ DUYỆT vào BT03 với «sở thích gắt» ở tiêu chí đầu (giảng viên luôn thấp hơn AI 1,0) và 2 lưu ý NHÁP mẫu «Chờ duyệt» → `Rút lưu ý` dùng được, ngăn lưu ý có việc ngay.
// Ghi thẳng DB bằng `gateway admin seed-guidance` (dev | test) — demo không phụ thuộc LLM thật. Idempotent: đủ 8 kết quả đã duyệt thì không thêm.
async function stepGuidanceDemo() {
  if (setting("SEED_GUIDANCE_DEMO", "") !== "1") return;
  console.log("[+] Học từ lần sửa: bật cờ cho lớp 761987 + 8 kết quả đã duyệt của BT03…");
  const out = gatewayAdmin("seed-guidance", ["--course", "761987", "--assignment", BT03]);
  if (!/seed-guidance: 0 /.test(out)) ctx.changed = true;
}

// ---- Điểm danh bằng mã (FEAT-attendance-selfcheck, 10.8 L7, US-AS-14 AC1) -------------------------------------------------
// Lớp 761988: bật self_checkin; buổi 1 có hai cửa sổ ĐÃ ĐÓNG (vòng 1: 22 lượt đủ ca cờ + 1 LATE; vòng 2 + RECHECK_MISS; headcount thấp hơn số lượt). sv.gioi không có lượt (điểm danh tay khi demo).
// Ghi thẳng DB bằng `gateway admin seed-checkin-demo` (dev | test). Idempotent: buổi 1 đã có cửa sổ thì không làm gì.
async function stepCheckinDemo() {
  console.log("[+] Điểm danh bằng mã: lớp 761988 bật, buổi 1 có hai cửa sổ đã đóng…");
  const out = gatewayAdmin("seed-checkin-demo", ["--course", "761988"]);
  if (!/seed-checkin-demo: 0 /.test(out)) ctx.changed = true;
}

// ---- Threads mẫu (FEAT-thread-discussion SRS 9.3, US-TH-07 AC1) -------------------------------------------------------------
// Lớp thứ ba 761989 riêng cho demo nhánh trả lời: giữ nguyên hai lớp 761987 / 761988, tên và quyền sinh viên, thông báo và các checker (check-chat-seed khoá số thread hai lớp đó).
// Lớp, hai tài khoản giả trùng họ tên (sv.trung1 / sv.trung2) và việc vào lớp đi qua API thật; nội dung ghi thẳng DB bằng `gateway admin seed-thread-demo` (dev | test): nhánh 8 trả lời, câu hay nhất của sinh viên / AI,
// bài có tag, `@AI` đã trả lời / chưa trả lời được, bình luận cha đã xoá còn trả lời. KHÔNG gọi route Threads nào và không tạo việc nền, nên THREAD_ASK_AI_ENABLED (mặc định tắt) không liên quan.
// Mã 761989 đã có nhưng không đúng lớp demo (tên, giảng viên) thì dừng, kể cả sau 409, và không đổi giảng viên lớp có sẵn; `seed-thread-demo` kiểm thêm mã tham gia. Idempotent: id sinh theo khoá, vào lớp lần hai trả 409.
const THREAD_DEMO = {
  code: "761989", join: "TH5D2RN", name: "An ninh mạng (demo Threads)",
  students: ["sv04", "sv05", "sv06", "sv07", "sv08"],
  pair: ["sv.trung1", "sv.trung2"], pairName: "Lê Minh Anh", // giữ khớp seedtool.ThreadDemoPair / ThreadDemoSameName
};

async function stepThreadDemo() {
  console.log(`[+] Threads mẫu: lớp ${THREAD_DEMO.code}, ${THREAD_DEMO.students.length + THREAD_DEMO.pair.length} sinh viên (2 tài khoản giả trùng họ tên) vào bằng mã, nhánh trả lời / câu hay nhất / tag / @AI…`);
  let row = await findCourse(call, ctx.tokens.admin, THREAD_DEMO.code);
  if (!row) {
    const body = { subject_code: "INT1006", class_code: THREAD_DEMO.code, name: THREAD_DEMO.name, semester: SEMESTER, join_code: THREAD_DEMO.join, teacher_id: ctx.ids.teacher };
    const r = await call("POST", "/admin/courses", { token: ctx.tokens.admin, key: `seed-course-${THREAD_DEMO.code}`, json: body, ok: [201, 409] });
    if (r.status === 201) ctx.changed = true;
    row = await findCourse(call, ctx.tokens.admin, THREAD_DEMO.code);
  }
  if (!row || row.name !== THREAD_DEMO.name || row.teacher?.id !== ctx.ids.teacher) {
    throw new Error("Seed dừng: không xác minh được lớp demo Threads và giảng viên.");
  }
  const { body: info } = await call("GET", `/courses/${row.id}/join-code`, { token: ctx.tokens.teacher });
  if (info.join_code !== THREAD_DEMO.join || !info.enabled || info.require_approval) {
    throw new Error("Seed dừng: mã hoặc chính sách tham gia lớp demo Threads không khớp.");
  }
  if (THREADS_ONLY) {
    assertSameStack(THREAD_DEMO.code, row.id);
    for (const k of THREAD_DEMO.students) ctx.tokens[k] = (await registerVerified(k)).access_token;
    await registerVerified("sv.moi"); // Đối chứng ngoài lớp, không join.
  }
  let code = 20229100; // MSSV giả; usedCodes tránh trùng mã `genCode`
  for (const k of THREAD_DEMO.pair) {
    do code++; while (usedCodes.has(String(code)));
    usedCodes.add(String(code));
    accounts.set(k, { email: k + DOMAIN, name: THREAD_DEMO.pairName, code: String(code) });
    ctx.tokens[k] = (await registerVerified(k)).access_token;
  }
  for (const k of [...THREAD_DEMO.students, ...THREAD_DEMO.pair]) await join(k, THREAD_DEMO.join);
  if (!/seed-thread-demo: 0 /.test(gatewayAdmin("seed-thread-demo", ["--course", THREAD_DEMO.code]))) ctx.changed = true;
}

// ---- chạy ------------------------------------------------------------------------------------------------------------
/** Chạy `fn` nền; lỗi của nó chỉ nổ ở lúc `await` kết quả (không làm sập tiến trình giữa chừng). */
function inBackground(fn) {
  const p = fn().then(() => null, (e) => e);
  return async () => {
    const e = await p;
    if (e) throw e;
  };
}

/** Id lớp qua API phải bằng id qua lệnh admin; lệch → thoát 2 (DEF-R105S-05). */
function assertSameStack(course, apiId) {
  let adminOut = null;
  try {
    adminOut = gatewayAdmin("seed-identity", ["--course", course]);
  } catch {
    /* lệnh lỗi (DB khác không có lớp): xử như lệch */
  }
  const cmd = process.env.SEED_ADMIN_CMD;
  const target = cmd ? cmd.replace(/\s+create\s*$/, "") : `docker compose exec gateway (project ${process.env.COMPOSE_PROJECT_NAME || "edupilot"})`;
  const bad = stackMismatch({ apiId, course, adminOut, adminTarget: target, api: API });
  if (bad) {
    console.error("Seed dừng:", mask(bad));
    process.exit(2);
  }
}

async function main() {
  const started = Date.now();
  if (IF_EMPTY && (await isSeeded())) {
    console.log("Đã có dữ liệu, không seed.");
    return;
  }
  await step1Admin();
  await step2Staff();
  if (THREADS_ONLY) {
    await stepThreadDemo();
    console.log("Seed riêng Threads xong: lớp 761989, 7 sinh viên. Admin có thể gán TA; sv.moi ở ngoài lớp.");
    return;
  }
  await step3Courses();
  assertSameStack("761987", ctx.ids["761987"]);
  await step4Sessions();
  await step5Roster();
  await step6Register();
  await collectIds();
  await step7Class2();
  await step8Mismatch();
  await step9Dismiss();
  await step10Exams();
  // DEF-Q2-S4-01: hai việc phần lớn là chờ (Quiz đóng + công bố ~140 s; BT03 chờ tới hạn 75 s) chạy NỀN song song với bước 11 (docling ~150 s, tuần tự có chủ đích).
  const quizDone = inBackground(setupQuiz);
  const assignmentsDone = inBackground(step18Assignments);
  await step11DocsEvents();
  await assignmentsDone();
  await step12Chat();
  await step13Threads();
  await step14Attendance();
  await step15Gradebook();
  await step15StudyTimeRisk();
  await step16Tickets();
  await step17Moderation();
  await quizDone();
  await step19Practice();
  await stepDecisionDemo();
  await stepGuidanceDemo();
  await stepCheckinDemo();
  await stepThreadDemo();
  console.log(`Seed xong trong ${Math.round((Date.now() - started) / 1000)} s.`);
  if (!ctx.changed) console.log("Seed xong (không đổi)");
  console.log(`  3 lớp: 761987 (mã AN7K2MQ, 30 sinh viên + 1 chờ duyệt EMAIL_MISMATCH), 761988 (mã BX4P9TW, 24 sinh viên + 3 chờ duyệt, tối đa 30), 761989 (mã ${THREAD_DEMO.join}, demo Threads: ${THREAD_DEMO.students.length + THREAD_DEMO.pair.length} sinh viên)`);
  console.log(`  ${3 + accounts.size} tài khoản (1 Admin, 1 giảng viên, 1 TA, ${accounts.size} sinh viên, gồm 2 tài khoản giả trùng họ tên của lớp demo Threads); mật khẩu = SEED_DEFAULT_PASSWORD`);
  console.log("  Lớp 761987: 20 câu trắc nghiệm APPROVED + 5 câu AI_DRAFT + 2 bài code; hai bài thi mẫu (24 lượt trắc nghiệm + 6 lượt code) tự đóng và công bố ≤ 3 phút — `node scripts/check-exam-seed.mjs bank|scores|demo`");
  console.log("  Lớp 761987: 6 tài liệu READY (quy chế trường scan = OTHER, quy chế học phần = COURSE_POLICY, 2 bài giảng, 1 đề tham khảo, 1 đáp án canary) + 2 sự kiện thi; lớp 761988: bài giảng dùng chung + 1 sự kiện — `node scripts/check-docs-seed.mjs`");
  console.log("  ≈ 150 câu hỏi chat riêng (sinh viên lớp 761987), 12 thread lớp 761987 + 3 thread lớp 761988 — `node scripts/check-chat-seed.mjs [threads]`");
  console.log("  Lớp 761987: điểm danh buổi 1–9 (270 dòng) + ≈ 60 lần phát biểu, thời gian học 10 tuần, at-risk C (AT_RISK) + sv12 / sv19 / sv26 (WATCH); 5 ticket đủ trạng thái; kiểm duyệt Threads (2 + 3 báo cáo, 1 ghim, 1 bình luận ẩn) — `node scripts/check-crm-seed.mjs`");
  console.log("  Lớp 761987: công thức điểm CONFIRMED (trích từ quy chế học phần bằng provider giả, TEACHER xác nhận), điểm giữa kỳ / cuối kỳ nhập bằng XLSX và đã công bố, sổ CHƯA chốt; lớp 761988: chưa có quy chế — `node scripts/check-grade-seed.mjs`");
  console.log("  Lớp 761987: Bài tập 03 (26 bài nộp: 13 app, 5 ZIP, 8 thư IMAP thử; 3 chưa khớp; chưa chấm) + Bài tập 04 (kênh Teams, chưa đồng bộ) — `node scripts/check-assignments-seed.mjs`");
  console.log("  Lớp 761987: Luyện đề — 82 câu APPROVED (8 chủ đề, gồm 8 trả lời ngắn + 2 tự luận) + 20 câu PENDING + 1 Quiz tính điểm (đã công bố, 3 lượt) + câu EXTRACTED / GENERATED có trích dẫn + ngân hàng riêng của lớp 761988 + ≈ 40 lượt của 13 sinh viên (B sai nhiều An toàn ứng dụng web; C đang dở 1 lượt) — `node scripts/check-practice-seed.mjs`");
  console.log(`  Decision model: provider \`decision-fake\` + 3 cổng ${setting("SEED_DECISION_DEMO", "") === "1" ? "BẬT cho lớp 761987 (SEED_DECISION_DEMO=1)" : "tắt (SEED_DECISION_DEMO=1 bật cả ba cho lớp 761987)"} — \`node scripts/check-decision-seed.mjs\``);
  console.log(`  Học từ lần sửa: ${setting("SEED_GUIDANCE_DEMO", "") === "1" ? "BẬT cho lớp 761987 + 8 kết quả BT03 đã duyệt, tiêu chí đầu giảng viên thấp hơn AI 1,0 (SEED_GUIDANCE_DEMO=1)" : "tắt (SEED_GUIDANCE_DEMO=1 bật cờ + dữ liệu demo cho BT03)"} — \`node scripts/check-guidance-seed.mjs\``);
  console.log("  Điểm danh bằng mã: lớp 761988 bật; buổi 1 có 2 cửa sổ đã đóng (22 lượt vòng 1 đủ ca cờ, vòng 2 + RECHECK_MISS, over_headcount); sv.gioi chưa có lượt — `node scripts/check-checkin-seed.mjs`");
  console.log("  Threads mẫu (lớp 761989): nhánh 8 trả lời, câu hay nhất (sinh viên và AI), bài có tag, @AI đã trả lời / chưa trả lời được, bình luận cha đã xoá còn trả lời, hai tài khoản giả trùng họ tên (sv.trung1, sv.trung2)");
  console.log("  Tài khoản mẫu: admin@ teacher@ ta@ sv.gioi@ sv.kha@ sv.nguyco@ sv.moi@ (@edupilot.local)");
}

main().catch((e) => {
  console.error("Seed lỗi:", mask(e.message));
  process.exit(1);
});

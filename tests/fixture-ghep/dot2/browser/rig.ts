import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page, type Response } from '@playwright/test';

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Rig thiếu ${name}`);
  return value;
}
function internal(name: string, protocols: string[], host: string) {
  let url: URL;
  try { url = new URL(required(name)); }
  catch { throw new Error(`URL rig không hợp lệ: ${name}`); }
  if (!protocols.includes(url.protocol) || url.hostname !== host) throw new Error(`Sai namespace: ${name}`);
  return url;
}
const noPdfWidth = process.env.QC_NO_PDF_WIDTH;
const db = noPdfWidth === undefined ? required('QC_PG_DB') : '';
const pg = noPdfWidth === undefined ? internal('QC_PG', ['postgres:', 'postgresql:'], 'postgres') : null;
export const rig = {
  base: required('QC_BASE'), mail: required('QC_MAILPIT'), out: required('QC_OUT'),
  run: required('QC_RUN_ID'), password: required('QC_PW'),
};
if (rig.base !== 'https://localhost' || rig.mail !== 'http://mailpit:8025' || rig.out !== '/out' ||
    !/^[a-z0-9]{8,16}$/.test(rig.run) || rig.password.length < 12) throw new Error('Sai cấu hình lượt luồng QC');
if (pg ? db !== `qc_luong_${rig.run}` || pg.pathname !== `/${db}` || pg.username !== 'qc_read' ||
    !pg.password || pg.search || pg.hash || (pg.port && pg.port !== '5432') ||
    internal('QC_REDIS', ['redis:', 'rediss:'], 'redis').href !== 'redis://redis:6379/0'
  : !['375','1440'].includes(noPdfWidth!) || ['QC_PG','QC_PG_DB','QC_REDIS'].some(k=>Object.hasOwn(process.env,k))) {
  throw new Error('Sai cấu hình lượt luồng QC');
}

export function requirePdfFake() {
  const url=internal('QC_FAKE_HTTP',['http:'],'fake-pdf');
  if(url.href!=='http://fake-pdf:8080/') throw new Error('Sai URL fake PDF');
  return url;
}

export type Width = 1440 | 375;
export type Role = 'gv' | 'ta' | 'a' | 'b' | 'ngoai' | 'admin';
export const id = (width: Width, n: number) => `20000000-0000-7000-8000-${String(width * 100 + n).padStart(12, '0')}`;
export const email = (width: Width, who: string) => `${rig.run}-${width}-${who}@fixture.invalid`;
export const v1 = '/api/v1';
export function uuid(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) throw new Error('Thiếu ID nghiệp vụ UUID');
  return value;
}

export async function open(browser: Browser, width: Width, egress: string[]) {
  const context = await browser.newContext({
    baseURL: rig.base, ignoreHTTPSErrors: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh',
    viewport: { width, height: width === 375 ? 812 : 900 }, hasTouch: width === 375, serviceWorkers: 'block',
  });
  await context.route(/^https?:/, r => {
    const origin = new URL(r.request().url()).origin;
    // Presign phải đi HTTPS qua Caddy cùng origin; không cho browser gọi MinIO qua HTTP.
    if (origin === rig.base) return r.fallback();
    egress.push(origin);
    return r.abort();
  });
  return context;
}

export async function login(page: Page, width: Width, who: 'gv'|'ta'|'a') {
  const [n,role] = ({gv:[1,'TEACHER'],ta:[2,'TA'],a:[3,'STUDENT']} as const)[who];
  const context=page.context();
  const got=await context.request.post(v1+'/auth/login',{
    headers:{Origin:rig.base},data:{email:email(width,who),password:rig.password},maxRedirects:0,maxRetries:0,
  });
  expect(got.status()).toBe(200);
  const body=await got.json();
  const uid=id(width,n), course=id(width,10);
  expect(body.user.id===uid && body.user.role===role && typeof body.access_token==='string').toBe(true);
  const cookies=await context.cookies(rig.base+v1+'/auth/refresh');
  expect(cookies.some(c=>c.name==='ep_rt' && c.httpOnly && c.path==='/api/v1/auth' && !!c.value)).toBe(true);
  // Bootstrap on a neutral route, before installing any case counters or fault injection.
  const [resumed,memberships]=await Promise.all([
    response(page,'POST','/auth/refresh'),response(page,'GET','/me/courses'),
    page.goto(`/settings?course=${course}`),
  ]);
  expect(resumed.status()).toBe(200);
  const user=(await resumed.json()).user;
  expect(user.id===uid && user.role===role && user.full_name===body.user.full_name).toBe(true);
  expect(memberships.status()).toBe(200);
  const data=await memberships.json();
  expect(data.items).toContainEqual(expect.objectContaining({
    course:expect.objectContaining({id:course,class_code:`QL${width}A`,status:'ACTIVE'}),
    role_in_course:role,enrollment_status:'ACTIVE',
  }));
  if(who==='a') {
    test.info().annotations.push({type:'dot2-stage',description:'NOTICE'});
    expect(data.tracking_notice_acked).toBe(false);
    const notice=page.getByRole('dialog',{name:'Thời gian học trên EduPilot'});
    await expect(notice).toBeVisible();
    const [ack,updated]=await Promise.all([
      response(page,'POST','/me/tracking-notice/ack'),response(page,'GET','/me/courses'),
      notice.getByRole('button',{name:'Đã hiểu',exact:true}).click(),
    ]);
    expect(ack.status()).toBe(204);
    expect(updated.status()).toBe(200);
    expect((await updated.json()).tracking_notice_acked).toBe(true);
    await expect(notice).toHaveCount(0);
  }
  const top=page.locator('[data-part=topbar]');
  await expect(top).toBeVisible();
  await expect(top).toContainText(user.full_name);
  await expect(top.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(`QL${width}A`));
  return body.access_token as string;
}
export async function choose(page: Page, width: Width, side: 'A'|'B') {
  const code = `QL${width}${side}`;
  const button = page.getByRole('button', { name: /^Chọn lớp/ });
  await expect(button).toBeVisible();
  if (!(await button.getAttribute('aria-label'))?.includes(code)) {
    await button.click();
    await page.getByRole('menuitem', { name: new RegExp(code) }).click();
  }
  await expect(button).toHaveAccessibleName(new RegExp(code));
}
export function response(page: Page, method: string, path: string | RegExp) {
  return page.waitForResponse(r => {
    const url = new URL(r.url());
    if (url.origin !== rig.base || r.request().method() !== method) return false;
    return typeof path === 'string' ? url.pathname === v1+path : path.test(url.pathname);
  });
}
export async function read(api: APIRequestContext, token: string, path: string, code = 200) {
  const r = await api.get(v1 + path, { headers: { Authorization: `Bearer ${token}` }, maxRedirects: 0 });
  expect(r.status(), `GET ${path}`).toBe(code);
  return r.json();
}
export async function picture(page: Page, width: Width, label: string) {
  if (/\/(invite|verify|reset)/.test(new URL(page.url()).pathname)) throw new Error('Không chụp màn có thể chứa token');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `${rig.out}/${rig.run}-${width}-${label}.png`, animations: 'disabled' });
}
export function check(r: Response, codes: number[]) {
  expect(codes, `${r.request().method()} ${new URL(r.url()).pathname.replace(/\/(verify|reset|invite)\/[^/]+/,'/$1/[redacted]')}`).toContain(r.status());
  return r;
}

interface Mail { ID: string; Subject: string; Created: string; To: {Address:string}[] }
async function mails(to: string, subject: RegExp, since: number) {
  const res = await fetch(`${rig.mail}/api/v1/messages?limit=200`, { redirect:'error' });
  if (!res.ok) throw new Error('Mailpit fixture không sẵn sàng');
  const data: {messages?: Mail[]} = await res.json();
  return (data.messages ?? []).filter(m => m.To.some(t => t.Address === to) && subject.test(m.Subject) && Date.parse(m.Created) >= since - 1000);
}
export async function oneMail(to: string, subject: RegExp, since: number) {
  await expect.poll(async () => (await mails(to, subject, since)).length, {timeout:60_000}).toBe(1);
  const rows = await mails(to, subject, since);
  expect(rows).toHaveLength(1);
  const res = await fetch(`${rig.mail}/api/v1/message/${encodeURIComponent(rows[0].ID)}`,{redirect:'error'});
  if (!res.ok) throw new Error('Không đọc được thư fixture');
  const data: {Text?: string} = await res.json();
  return { id:rows[0].ID, text:data.Text ?? '' };
}
export function mailLink(text: string, prefix: string) {
  for (const match of text.matchAll(/https?:\/\/[^\s<>")]+/g)) {
    const url = new URL(match[0]);
    if (url.origin === rig.base && url.pathname.startsWith(prefix)) return url.pathname + url.search;
  }
  throw new Error('Thư không có link đúng origin và thao tác');
}

const audits = new WeakMap<ReturnType<typeof test.info>,number>();
function noPdfScalar(query: string, vars: Record<string,string>) {
  const info=test.info(), width=Number(noPdfWidth) as Width;
  const title=info.title;
  if(info.project.name!==noPdfWidth || process.env.QC_F1_EXPIRY==='1' || vars.course!==id(width,10)) throw new Error('Sai mốc đọc no-PDF');
  let op:string, arg:string[]=[];
  if(title==='F1.register.verify sv app' && query==="SELECT count(*) FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'who'::uuid AND status='ACTIVE'"){
    op='pre-verify'; arg=[uuid(vars.who)];
  }else if(title==='F1.join.mismatch sv app' && query==="SELECT status::text||'|'||warning FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'who'::uuid"){
    op='email-mismatch'; arg=[uuid(vars.who)];
  }else if(title==='F3.privacy.other sv app' && vars.uid===id(width,3) &&
           query==="SELECT count(*) FROM llm_audit WHERE user_id=:'uid'::uuid AND course_id=:'course'::uuid"){
    const calls=audits.get(info)??0;
    if(calls>1) throw new Error('Sai thứ tự mốc đọc no-PDF');
    op=calls===0?'audit-before':'audit-after';
    audits.set(info,calls+1);
  }else throw new Error('SELECT không có trong ma trận no-PDF');
  try {
    return execFileSync(process.execPath,['fixture-luong/no-pdf-db-mailbox.mjs','request',rig.run,String(width),title,op,randomBytes(16).toString('hex'),...arg],
      {encoding:'utf8',timeout:10_000,stdio:['ignore','pipe','pipe']});
  } catch { throw new Error('Không có ACK của mốc đọc no-PDF'); }
}

// PDF giữ psql/role riêng chỉ đọc; no-PDF gửi mã mốc, không gửi SQL/credential.
export function scalar(query: string, vars: Record<string, string> = {}) {
  if (!pg) return noPdfScalar(query,vars);
  if (!/^SELECT\s/i.test(query.trim()) || query.includes(';')) throw new Error('Probe DB chỉ cho một SELECT');
  for (const [k,v] of Object.entries(vars)) {
    if (!/^[a-z_]+$/.test(k) || !/^[a-zA-Z0-9_-]+$/.test(v)) throw new Error('Sai khóa đọc fixture');
  }
  try {
    return execFileSync('psql', ['-XAtq','-v','ON_ERROR_STOP=1',...Object.entries(vars).flatMap(([k,v])=>['-v',`${k}=${v}`])], {
      input:`BEGIN READ ONLY;\n${query};\nROLLBACK;\n`, encoding:'utf8', timeout:5_000,
      env:{ ...process.env, PGHOST:'postgres', PGPORT:'5432', PGUSER:decodeURIComponent(pg.username), PGPASSWORD:decodeURIComponent(pg.password), PGDATABASE:db, PGOPTIONS:'-c statement_timeout=3000 -c default_transaction_read_only=on' },
      stdio:['pipe','pipe','pipe'],
    }).trim();
  } catch { throw new Error('SELECT fixture thất bại; kiểm quyền đọc và psql nội bộ'); }
}

type GradeCount = { attempts:number; ok:number };
export async function fakeStats(){
  const r=await fetch(new URL('/fixture/counts',requirePdfFake()),{redirect:'error',signal:AbortSignal.timeout(3000)});
  if(!r.ok) throw new Error('Thiếu bộ đếm HTTP fixture PDF');
  return r.json() as Promise<{grading:Record<`QCPDFSUBMISSION${Width}MARKER`,GradeCount>}>;
}

export type Actor = { page: Page; context: BrowserContext; token: string };

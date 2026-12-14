import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { check, email, id, login, mailLink, oneMail, read, response, rig, scalar, uuid } from './rig';
import { auth, btn, course, h1, run } from './no-pdf-case';

const pass=()=>`Q!${randomUUID()}a9`;

async function register(p:Page,address:string,password:string){
  await p.goto('/register');
  await p.getByLabel('Họ và tên',{exact:true}).fill('Sinh viên tổng hợp mới');
  await p.getByLabel('Email',{exact:true}).fill(address);
  await p.getByLabel('Mật khẩu',{exact:true}).fill(password);
  const t=Date.now(), sent=response(p,'POST','/auth/register');
  await btn(p,'Tạo tài khoản').click(); check(await sent,[201,202,200]);
  await expect(h1(p,'Kiểm tra email của bạn')).toBeVisible();
  return mailLink((await oneMail(address,/xác (minh|nhận)/i,t)).text,'/verify');
}

async function verify(p:Page,link:string){
  const ack=response(p,'POST','/auth/verify-email');
  await p.goto(link); check(await ack,[200,204]);
  await expect(p).not.toHaveURL(/token=/);
}

run('F1.register.verify','sv',async(w,page)=>{
  const p=await page(), pre=await page(), address=email(w,'register'), password=pass();
  const link=await register(p,address,password);
  const identity=response(pre,'POST','/auth/login');
  const token=await login(pre,address,password);
  const uid=uuid((await (await identity).json()).user.id);
  const verification=await read(pre.context().request,token,'/me/today');
  expect(verification).toMatchObject({no_course:true,email_verified:false,recommended:{kind:'VERIFY_EMAIL'}});
  const primary=pre.locator('main [data-part=primary-action]');
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveText(/xác minh/i);
  for(const path of ['/api/v1/courses/join/preview','/api/v1/courses/join']){
    const forbidden=await pre.context().request.post(path,{
      headers:auth(token),data:{code:w===1440?'FTAH23K':'FTAM23K'},maxRedirects:0,
    });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toMatchObject({code:'EMAIL_NOT_VERIFIED'});
  }
  expect((await read(pre.context().request,token,'/me/courses')).items).toEqual([]);
  expect(scalar("SELECT count(*) FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'who'::uuid AND status='ACTIVE'",
    {course:id(w,10),who:uid})).toBe('0');
  await verify(p,link);
  const replay=response(p,'POST','/auth/verify-email');
  await p.goto(link);
  expect(await check(await replay,[410]).json()).toMatchObject({code:'LINK_INVALID',details:{reason:'used'}});
  await expect(h1(p,'Liên kết đã được dùng')).toBeVisible();
  await login(p,address,password);
  await expect(p.locator('main').getByPlaceholder('Ví dụ: ABC2345')).toBeVisible();
});

for(const [choice,label,role] of [['TEACHER','Giảng viên','gv'],['TA','Trợ giảng','ta']] as const){
  run(`F1.invite.${choice.toLowerCase()}`,role,async(w,page,actor)=>{
    const {page:a}=await actor('admin'), p=await page(), address=email(w,`invite-${role}`), password=pass();
    await a.goto('/admin/users'); await btn(a,'Mời giảng viên').click();
    await a.getByLabel('Email',{exact:true}).fill(address);
    await a.getByLabel('Họ và tên',{exact:true}).fill('Cán bộ fixture được mời');
    await a.getByLabel('Vai',{exact:true}).selectOption(choice);
    const t=Date.now(), sent=response(a,'POST','/admin/users');
    await btn(a,'Gửi lời mời').click(); check(await sent,[201]);
    const link=mailLink((await oneMail(address,/mời|invite/i,t)).text,'/invite/');
    await p.goto(link);
    await expect(p.getByRole('heading',{name:new RegExp(`bạn được mời làm ${label}`,'i')})).toBeVisible();
    await expect(p).not.toHaveURL(u=>u.pathname===link);
    await p.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await p.getByLabel('Nhập lại mật khẩu',{exact:true}).fill(password);
    const accepted=response(p,'POST','/auth/accept-invite');
    await btn(p,'Đặt mật khẩu và vào').click();
    const res=check(await accepted,[200]);
    expect((await res.json()).user.role).toBe(choice);
    await expect(p).toHaveURL(/\/$/);
    await p.goto(link);
    await expect(h1(p,'Lời mời không dùng được')).toBeVisible();
    await expect(btn(p,'Đặt mật khẩu và vào')).toHaveCount(0);
  });
}

run('F1.password.revoke','sv',async(w,page)=>{
  const p=await page(), old=await page(), address=email(w,'reset'), password=pass(), next=pass();
  await verify(p,await register(p,address,password));
  const prior=await login(old,address,password), t=Date.now();
  async function forgot(address:string){
    await p.goto('/forgot-password'); await p.getByLabel('Email',{exact:true}).fill(address);
    const ack=response(p,'POST','/auth/forgot-password');
    await btn(p,'Gửi hướng dẫn').click(); check(await ack,[200,202,204]);
    const note=p.getByRole('status').filter({hasText:'Nếu email này có tài khoản'});
    await expect(note).toBeVisible(); return note.innerText();
  }
  const known=await forgot(address);
  expect(await forgot(email(w,'unknown'))).toBe(known);
  const link=mailLink((await oneMail(address,/đặt lại|mật khẩu/i,t)).text,'/reset');
  await p.goto(link);
  await p.getByLabel('Mật khẩu mới',{exact:true}).fill(next);
  await p.getByLabel('Nhập lại mật khẩu',{exact:true}).fill(next);
  await btn(p,'Đổi mật khẩu').click();
  await expect(h1(p,'Mật khẩu đã được đổi. Hãy đăng nhập lại.')).toBeVisible();
  await read(old.context().request,prior,'/me/courses',401);
  await old.goto('/settings'); await expect(old).toHaveURL(/\/login/);
  const failed=await p.context().request.post('/api/v1/auth/login',{data:{email:address,password}});
  expect(failed.status()).toBe(401);
  await login(p,address,next);
  await p.goto(link);
  await expect(h1(p,'Liên kết không dùng được')).toBeVisible();
  await expect(btn(p,'Đổi mật khẩu')).toHaveCount(0);
});

run('F1.join.mismatch','sv',async(w,page,actor)=>{
  const p=await page(), address=email(w,'mismatch'), password=pass();
  const studentCode=`F${String(w).padStart(4,'0')}3`, t=Date.now();
  const registered=await p.context().request.post('/api/v1/auth/register',{
    data:{email:address,password,full_name:'Sinh viên đối chứng lệch email',student_code:studentCode},
    maxRedirects:0,
  });
  expect(registered.status()).toBe(202);
  await verify(p,mailLink((await oneMail(address,/xác (minh|nhận)/i,t)).text,'/verify'));
  const identity=response(p,'POST','/auth/login');
  const token=await login(p,address,password), uid=uuid((await (await identity).json()).user.id);
  expect(uid).not.toBe(id(w,3));
  const joined=await p.context().request.post('/api/v1/courses/join',{
    headers:auth(token),data:{code:w===1440?'FTAH23K':'FTAM23K'},maxRedirects:0,
  });
  expect(joined.status()).toBe(200);
  expect(await joined.json()).toMatchObject({status:'PENDING',course_id:id(w,10)});
  expect(scalar("SELECT status::text||'|'||warning FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'who'::uuid",
    {course:id(w,10),who:uid})).toBe('PENDING|EMAIL_MISMATCH');
  expect((await read(p.context().request,token,'/me/courses')).items).not.toEqual(expect.arrayContaining([
    expect.objectContaining({course:expect.objectContaining({id:id(w,10)}),status:'ACTIVE'}),
  ]));
  for(const path of [`${course(w)}/assignments`,`${course(w)}/students/${id(w,3)}/profile`]){
    const denied=await p.context().request.get(`/api/v1${path}`,{headers:auth(token),maxRedirects:0});
    expect([403,404]).toContain(denied.status());
  }
  const gv=await actor('gv');
  await gv.page.goto(`/class/members?course=${id(w,10)}&tab=pending`);
  const row=gv.page.locator('table tbody tr:visible, li[data-row-key]:visible').filter({hasText:address});
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Email chưa khớp MSSV',{exact:true})).toBeVisible();
});

const expired=(w:number,purpose:string)=>`${rig.run}-${w}-${purpose}-expired-fixture-token`;
const enableExpiry=()=>test.skip(process.env.QC_F1_EXPIRY!=='1','NOT_RUN: requires isolated expiry sidecar; do not seed on shared run');

run('F1.verify.expired-resend','sv',async(w,page)=>{
  enableExpiry();
  const p=await page(), address=email(w,'verify-expired');
  await p.clock.install();
  const invalid=response(p,'POST','/auth/verify-email');
  await p.goto(`/verify-email?token=${expired(w,'verify')}`);
  expect(await check(await invalid,[410]).json()).toMatchObject({code:'LINK_INVALID',details:{reason:'expired'}});
  await expect(h1(p,'Liên kết đã hết hạn.')).toBeVisible();
  await expect(p).not.toHaveURL(/token=/);
  const send=btn(p,'Gửi lại thư');
  await p.getByLabel('Email',{exact:true}).fill(address);
  const t=Date.now(), ack=response(p,'POST','/auth/resend-verification');
  await send.click();
  check(await ack,[202]);
  const countdown=p.getByRole('button',{name:/^Gửi lại thư \(\d+ giây\)$/});
  await expect(countdown).toBeDisabled();
  await expect(countdown).toHaveText('Gửi lại thư (60 giây)');
  await p.clock.runFor(59_000);
  await expect(countdown).toBeDisabled();
  await p.clock.runFor(1_000);
  await expect(send).toBeEnabled();
  // Only the browser clock advanced. Do not send again against the real server cooldown.
  const newLink=mailLink((await oneMail(address,/xác (minh|nhận)/i,t)).text,'/verify');
  expect(!newLink.includes(expired(w,'verify'))).toBe(true);
  await verify(p,newLink);
  await expect(h1(p,'Email đã được xác minh.')).toBeVisible();
});

for(const [purpose,path,title] of [
  ['invite','/invite/','Lời mời không dùng được'],
  ['reset','/reset-password?token=','Liên kết không dùng được'],
] as const){
  run(`F1.${purpose}.expired`,purpose==='invite'?'ta':'sv',async(w,page)=>{
    enableExpiry();
    const p=await page(), token=expired(w,purpose);
    const preview=response(p,'POST','/auth/tokens/preview');
    await p.goto(`${path}${token}`);
    expect(await check(await preview,[410]).json()).toMatchObject({code:'LINK_INVALID',details:{reason:'expired'}});
    await expect(h1(p,title)).toBeVisible();
    await expect(btn(p,purpose==='invite'?'Đặt mật khẩu và vào':'Đổi mật khẩu')).toHaveCount(0);
    await expect(p).not.toHaveURL(u=>u.href.includes(token));
    const endpoint=purpose==='invite'?'/auth/accept-invite':'/auth/reset-password';
    const data=purpose==='invite'?{token,password:pass()}:{token,new_password:pass()};
    const denied=await p.context().request.post(`/api/v1${endpoint}`,{data,maxRedirects:0});
    expect(denied.status()).toBe(410);
    expect(denied.headers()['set-cookie']).toBeUndefined();
    expect(await denied.json()).toMatchObject({code:'LINK_INVALID',details:{reason:'expired'}});
    if(purpose==='reset') await login(p,email(w,'a')); // mật khẩu cũ còn hiệu lực khi link quá hạn
    else {
      const privatePage=await p.context().request.get('/api/v1/me/courses',{maxRedirects:0});
      expect(privatePage.status()).toBe(401);
    }
  });
}

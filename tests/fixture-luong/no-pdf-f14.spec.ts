import { randomUUID } from 'node:crypto';
import { expect, type Route } from '@playwright/test';
import { check, choose, id, read, response, uuid } from './rig';
import { auth, btn, course, h1, run } from './no-pdf-case';

run('F14.empty','admin',async(_,__,actor)=>{
  const {page}=await actor('admin');
  await page.goto('/');
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toBeVisible();
  await expect(page.locator('main [data-ep-panel]')).toHaveCount(0);
});

for(const role of ['gv','ta'] as const){
  run('F14.scheme',role,async(w,_,actor)=>{
    const {page,context,token}=await actor(role);
    await page.goto(`/?course=${id(w,11)}`);
    await choose(page,w,'B');
    const href=`/gradebook/scheme?course=${id(w,11)}`;
    const today=await read(context.request,token,`${course(w,11)}/today`);
    expect(today.actions.filter((a:{kind:string})=>a.kind==='GRADE_SCHEME_UNCONFIRMED')).toEqual([expect.objectContaining({href})]);
    const link=page.locator(`main a[href="${href}"]`).first();
    await expect(link).toBeVisible();
    await expect(page.locator(`main a[href="/gradebook/scheme?course=${id(w,10)}"]`)).toHaveCount(0);
    await link.click();
    await expect(page).toHaveURL(u=>u.pathname==='/gradebook/scheme'&&u.searchParams.get('course')===id(w,11));
  });
}

run('F14.admin.source','admin',async(w,_,actor)=>{
  const {page,context,token}=await actor('admin');
  await page.goto('/');
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toBeVisible();
  const classCode=`QCF14-${w}`;
  const created=await context.request.post('/api/v1/admin/courses',{
    headers:{...auth(token),'Idempotency-Key':randomUUID()},
    data:{subject_code:'QC-DS',class_code:classCode,name:'Lớp chưa gán giảng viên',semester:'2026-2027-HK1'},
    maxRedirects:0,
  });
  expect(created.status()).toBe(201);
  const data=await created.json(), cid=uuid(data.id);
  expect(data.teacher).toBeNull();
  try{
    const get=response(page,'GET','/me/today');
    await page.reload();
    expect(await check(await get,[200]).json()).toMatchObject({count:1,actions:[
      {id:`COURSE_NO_TEACHER:${cid}`,kind:'COURSE_NO_TEACHER',course:{id:cid,class_code:classCode},href:'/admin/courses'},
    ]});
    await expect(h1(page,'1 việc cần xử lý hôm nay')).toBeVisible();
    const row=page.locator('main li[data-kind="COURSE_NO_TEACHER"]');
    await expect(row).toHaveCount(1);
    const link=row.getByRole('link',{name:'Gán giảng viên',exact:true});
    await expect(link).toHaveAttribute('href','/admin/courses');
    await expect(row.getByRole('link')).toHaveCount(1);
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(u=>u.pathname==='/admin/courses');
    await expect(page.locator('main').getByText(classCode,{exact:true})).toBeVisible();
  } finally {
    // Restore only the class created by this case in the disposable rig.
    const archive=await context.request.post(`/api/v1/admin/courses/${cid}/archive`,{headers:auth(token),maxRedirects:0});
    expect(archive.status()).toBe(200);
  }
  const after=response(page,'GET','/me/today');
  await page.goto('/');
  expect(await check(await after,[200]).json()).toMatchObject({count:0,actions:[]});
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toBeVisible();
  await expect(page.locator('main [data-ep-panel]')).toHaveCount(0);
});

for(const role of ['gv','ta'] as const){
  run('F14.scope',role,async(w,_,actor)=>{
    const {page}=await actor(role);
    const picker=page.getByRole('button',{name:/^Chọn lớp/});
    await page.goto(`/?course=${id(w,10)}`);
    await choose(page,w,'A');
    const bHref=`/gradebook/scheme?course=${id(w,11)}`;
    const bLink=page.locator(`main a[href="${bHref}"]`);
    await expect(page.getByRole('heading',{level:1})).toHaveText(/việc cần xử lý hôm nay/);
    await expect(bLink).toHaveCount(0);
    const picked=response(page,'GET',`${course(w,11)}/today`);
    await choose(page,w,'B');
    const b=await check(await picked,[200]).json();
    expect(b.actions).toEqual(expect.arrayContaining([expect.objectContaining({kind:'GRADE_SCHEME_UNCONFIRMED',href:bHref})]));
    expect(b.actions.every((x:{course?:{id:string}})=>x.course?.id===id(w,11))).toBe(true);
    const all=response(page,'GET','/me/today');
    await picker.click();
    await page.getByRole('menuitem',{name:'Tất cả lớp của tôi',exact:true}).click();
    expect(await check(await all,[200]).json()).toMatchObject({actions:expect.arrayContaining([
      expect.objectContaining({kind:'GRADE_SCHEME_UNCONFIRMED',course:expect.objectContaining({id:id(w,11)})}),
    ])});
    await expect(picker).toHaveAccessibleName(/tất cả lớp/i);
    const row=page.locator('main li[data-kind="GRADE_SCHEME_UNCONFIRMED"]').filter({hasText:`QL${w}B`});
    await expect(row).toHaveCount(1);
    if(role==='ta') await expect(page.locator('main').getByRole('button',{name:'Bỏ qua',exact:true})).toHaveCount(0);
    const link=row.locator(`a[href="${bHref}"]`);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(u=>u.pathname==='/gradebook/scheme'&&u.searchParams.get('course')===id(w,11));
  });
}

for(const role of ['gv','ta'] as const){
  run('F14.threads.source',role,async(w,_,actor)=>{
    const staff=await actor(role), sv=await actor('a'), path=course(w,11), cid=id(w,11);
    const {page,context,token}=staff;
    const today=()=>read(context.request,token,`${path}/today`);
    const skipped=(d:{actions:Array<{kind:string;title:string}>})=>Number(d.actions.find(a=>a.kind==='AI_CONFIRM')?.title.match(/(\d+) câu hỏi AI chưa trả lời được/)?.[1] ?? 0);
    const before=await today(), beforeSkipped=skipped(before);
    const other=before.actions.find((a:{kind:string})=>a.kind==='GRADE_SCHEME_UNCONFIRMED');
    expect(other).toMatchObject({href:`/gradebook/scheme?course=${cid}`});

    const title=`Câu hỏi cây tìm kiếm F14 ${w} ${role}`;
    await sv.page.goto(`/threads?course=${cid}`);
    await choose(sv.page,w,'B');
    await sv.page.getByRole('button',{name:'Đặt câu hỏi',exact:true}).first().click();
    await sv.page.getByLabel(/Tiêu đề/).fill(title);
    await sv.page.getByLabel(/Nội dung/).fill('Cây tìm kiếm cân bằng duy trì chiều cao như thế nào?');
    const created=response(sv.page,'POST',`${path}/threads`);
    await btn(sv.page,'Đăng').and(sv.page.locator('[data-part=thread-form] button')).click();
    const tid=uuid((await check(await created,[201]).json()).thread.id);
    const thread=()=>read(context.request,token,`${path}/threads/${tid}`);
    await expect.poll(async()=>(await thread()).thread,{timeout:45_000}).toMatchObject({ai_state:'SKIPPED',ai_skip_reason:'NO_CONTEXT'});
    await expect.poll(async()=>skipped(await today()),{timeout:60_000}).toBe(beforeSkipped+1);

    const got=response(page,'GET',`${path}/today`);
    await page.goto(`/?course=${cid}`);
    const href=`/threads?state=pending&course=${cid}`;
    expect(await check(await got,[200]).json()).toMatchObject({actions:expect.arrayContaining([
      expect.objectContaining({id:`AI_CONFIRM:${cid}`,href}),
    ])});
    const row=page.locator('main li[data-kind="AI_CONFIRM"]');
    await expect(row).toContainText(`${beforeSkipped+1} câu hỏi AI chưa trả lời được`);
    await row.locator(`a[href="${href}"]`).click();
    await expect(page).toHaveURL(u=>u.pathname==='/threads'&&u.searchParams.get('state')==='pending');
    await expect(page.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(`QL${w}B`));
    const opened=page.locator(`[data-part=thread-list] a[href^="/threads/${tid}"]`).filter({hasText:title});
    await expect(opened).toHaveCount(1);
    await opened.click();
    await expect(h1(page,title)).toBeVisible();
    const reply=`Dựa vào chiều cao của hai cây con, rồi cân bằng khi chênh lệch tăng. Đối chứng F14 ${role}.`;
    await page.getByLabel('Bình luận',{exact:true}).fill(reply);
    const posted=response(page,'POST',`${path}/threads/${tid}/posts`);
    await btn(page,'Đăng').and(page.locator('[data-part=reply-form] button')).click();
    check(await posted,[201]);
    expect((await thread()).posts.filter((p:{body:string})=>p.body===reply)).toHaveLength(1);
    await expect.poll(async()=>skipped(await today()),{timeout:60_000}).toBe(beforeSkipped);
    const updated=response(page,'GET',`${path}/today`);
    await page.goto(`/?course=${cid}`);
    const after=await check(await updated,[200]).json();
    expect(skipped(after)).toBe(beforeSkipped);
    expect(after.actions).toEqual(expect.arrayContaining([expect.objectContaining({id:other.id,href:other.href})]));
    await expect(page.locator(`main a[href="${other.href}"]`)).toBeVisible();
  });
}

run('F14.scope-denied','sv',async(w,_,actor)=>{
  const {page,context,token}=await actor('b'); // ACTIVE ở B, không thuộc A
  const blocked=await context.request.get(`/api/v1${course(w)}/today`,{headers:auth(token),maxRedirects:0});
  expect([403,404]).toContain(blocked.status());
  const allowed=await read(context.request,token,`${course(w,11)}/today`);
  expect(allowed).toMatchObject({no_course:false,email_verified:true});
  expect(Object.hasOwn(allowed,'actions')).toBe(false);
  await page.goto(`/?course=${id(w,11)}`);
  await expect(page.getByRole('heading',{level:1})).toHaveText(/^Chào /);
  await expect(page.locator('main li[data-kind="GRADE_SCHEME_UNCONFIRMED"]')).toHaveCount(0);
});

run('F14.urgent-and-no-destination','gv',async(w,_,actor)=>{
  const {page}=await actor('gv');
  await choose(page,w,'B');
  const path=`/api/v1${course(w,11)}/today`, destination=`/threads?state=pending&course=${id(w,11)}`;
  const ref={id:id(w,11),class_code:`QL${w}B`};
  const fixture={count:3,attention:[],attention_total:0,upcoming:[] as Array<{at:string;title:string;place:string;course:typeof ref}>,actions:[
    {id:'fixture-urgent',kind:'AI_CONFIRM',urgency:'overdue',title:'Câu trả lời cần xem',reason:'Chờ xác nhận.',course:ref,href:destination},
    {id:'fixture-info',kind:'COURSE_SETUP',urgency:'normal',title:'Mục chỉ đọc',reason:'Không có đích.',course:ref,href:''},
    {id:'fixture-later',kind:'EXAM_SIMILARITY',urgency:'normal',title:'Việc khi rảnh',reason:'Chỉ đọc.',course:ref,href:''},
  ]};
  let payload=fixture;
  await page.route(u=>u.pathname===path,r=>r.fulfill({status:200,json:payload}));
  await page.goto(`/?course=${id(w,11)}`);
  await expect(h1(page,'3 việc cần xử lý hôm nay')).toBeVisible();
  const content=page.locator('main');
  expect(await content.locator('[data-group]').evaluateAll(groups=>groups.map(g=>g.getAttribute('data-group')))).toEqual(['urgent','today','later']);
  const primary=content.locator('a[data-variant="primary"]');
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveAttribute('href',destination);
  for(const kind of ['COURSE_SETUP','EXAM_SIMILARITY']){
    const row=content.locator(`li[data-kind="${kind}"]`);
    await expect(row).toBeVisible();
    await expect(row.locator('a,button,[role="button"],[tabindex="0"]')).toHaveCount(0);
  }
  expect(await content.evaluate(el=>el.scrollWidth <= el.clientWidth+1)).toBe(true);
  payload={...fixture,count:0,actions:[],upcoming:[{at:'2026-12-15T02:00:00Z',title:'Buổi tổng hợp còn hợp lệ',place:'',course:ref}]};
  await page.reload();
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toBeVisible();
  await expect(content.locator('[data-group], li[data-kind]')).toHaveCount(0);
  await expect(content.getByRole('heading',{name:'Sắp tới',exact:true})).toBeVisible();
  await expect(content.getByRole('link',{name:'Buổi tổng hợp còn hợp lệ',exact:true})).toHaveAttribute('href','/calendar');
},'ui-only');

run('F14.retry','admin',async(_,__,actor)=>{
  const {page}=await actor('admin');
  const url=(u:URL)=>u.pathname==='/api/v1/me/today';
  const fault=(r:Route)=>r.fulfill({status:500,json:{code:'INTERNAL',message:'QC UI only'}});
  await page.route(url,fault);
  await page.goto('/');
  await expect(btn(page,'Thử lại')).toBeVisible();
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toHaveCount(0);
  await page.unroute(url,fault);
  const methods:string[]=[];
  page.on('request',r=>{if(url(new URL(r.url()))) methods.push(r.method());});
  const ack=response(page,'GET','/me/today');
  await btn(page,'Thử lại').click(); check(await ack,[200]);
  await expect(h1(page,'Không có việc cần xử lý hôm nay')).toBeVisible();
  expect(methods).toEqual(['GET']);
},'ui-only');

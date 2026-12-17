import { expect, test, type Page, type Response } from '@playwright/test';
import { email, open, read, response, rig } from './rig';
import { id, nextAssignment, parseReceipt, readReceipt, type Assignment, type Class, type Width } from './asg1-oracle';

function stage(description:string) {
  test.info().annotations.push({type:'asg1-stage',description});
}

const file = '/fixture/asg1-oracle.json';
const heading = 'Bài tập';
const detail = 'a[href^="/assignments/"]:not([data-variant="primary"])';
const listPath = (course: Class) => `/courses/${course.id}/assignments`;
const hrefOf = (a: Assignment, course: Class) => `/assignments/${a.id}?course=${course.id}`;

function oracle(width: Width) {
  if (process.env.QC_ASG_APPROVAL !== 'isolated-asg1-gateway' ||
      process.env.QC_ASG_FE !== '21581de814ebfbd8bb9df28a80d0e6d862f46b6c' ||
      process.env.QC_ASG_GATEWAY !== '28d8b5d5aec708668002d114253e6cb75a09eb4a') throw new Error('ASG1_NOT_AUTHORIZED');
  return parseReceipt(readReceipt(file), process.env.QC_ASG_ORACLE_SHA256 ?? '', rig.run, process.env.QC_ASG_NONCE ?? '', width);
}

async function pageIDs(r: Response, cursor: string | null, expected: Assignment[]) {
  expect(r.status()).toBe(200);
  const query = new URL(r.url()).searchParams;
  expect([...query.keys()].sort()).toEqual(cursor ? ['cursor','limit'] : ['limit']);
  expect(query.get('limit')).toBe('50');
  expect(query.get('cursor') === cursor).toBe(true);
  const body = await r.json() as { items: { id: string; title: string; due_at: string; my: { state:string } }[]; next_cursor?: string | null };
  expect(body.items.map(a=>[a.id,a.title,Date.parse(a.due_at),a.my.state])).toEqual(expected.map(a=>[a.id,a.title,a.dueMs,'NOT_SUBMITTED']));
  expect(body.next_cursor == null || (typeof body.next_cursor === 'string' && body.next_cursor.length > 0 && body.next_cursor.length <= 2048)).toBe(true);
  return body.next_cursor ?? null;
}

async function verifyList(page: Page, course: Class, now: number, width: Width, account:string) {
  const main=page.getByRole('main'), rows=main.locator('[data-part="assignment-row"]');
  const rowFor=(a:Assignment)=>rows.filter({has:page.locator(`${detail}[href="${hrefOf(a,course)}"]`)});
  const link=main.getByRole('link',{name:'Nộp bài',exact:true});
  const primary=main.locator('[data-variant="primary"]').or(link).or(main.getByRole('button',{name:'Nộp bài',exact:true}));
  const more=main.getByRole('button',{name:'Tải thêm',exact:true});
  const hits:{method:string;path:string}[]=[];
  const path=listPath(course);
  const count=(r:import('@playwright/test').Request)=>{
    const url=new URL(r.url());
    if (url.origin===rig.base && /^\/api\/v1\/courses\/[^/]+\/assignments\/?$/.test(url.pathname))
      hits.push({method:r.method(),path:url.pathname});
  };
  page.on('request',count);
  const assertCTA=async (shown:Assignment[],at=now)=>{
    const a=nextAssignment({...course,rows:shown},at);
    await expect(primary).toHaveCount(a?1:0);
    if(!a) return;
    const cta=rowFor(a).getByRole('link',{name:'Nộp bài',exact:true});
    await expect(cta).toHaveAttribute('href',hrefOf(a,course));
    await expect(cta).toHaveAttribute('data-variant','primary');
    if(width===375) {
      const box=await cta.boundingBox();
      expect(Math.min(box?.width??0,box?.height??0)).toBeGreaterThanOrEqual(44);
    }
  };
  try {
    stage(`${course.status}_NAV`);
    const first=response(page,'GET',path);
    await page.goto(`/assignments?course=${course.id}`);
    let shown=course.rows.slice(0,50);
    stage(`${course.status}_GET`);
    let cursor=await pageIDs(await first,null,shown);
    stage(`${course.status}_UI`);
    const bar=page.locator('[data-part=topbar]');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button',{name:account,exact:true})).toBeVisible();
    const code=`QL${width}${course.status==='ACTIVE'?'A':'B'}`;
    await expect(bar.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(code));
    await expect(main.getByRole('heading',{name:heading,level:1,exact:true})).toBeVisible();
    const todo=main.getByRole('list',{name:'Cần nộp',exact:true});
    await expect(todo).toBeVisible();
    await expect(main.getByRole('list',{name:'Đã nộp, chờ điểm',exact:true})).toHaveCount(0);
    await expect(main.getByRole('list',{name:'Đã có điểm',exact:true})).toHaveCount(0);
    await expect(todo.locator('[data-part="assignment-row"]')).toHaveCount(shown.length);
    await assertCTA(shown);
    const visited=new Set<string>();
    while (cursor!==null) {
      expect(visited.has(cursor)).toBe(false);
      visited.add(cursor);
      expect(shown.length).toBeLessThan(course.rows.length);
      stage('MORE_ACTION');
      const ack=response(page,'GET',path);
      if (width===375) {
        const box=await more.boundingBox();
        expect(Math.min(box?.width??0,box?.height??0)).toBeGreaterThanOrEqual(44);
        await more.tap();
      } else await more.click();
      const next=course.rows.slice(shown.length,shown.length+50);
      stage('MORE_GET');
      cursor=await pageIDs(await ack,cursor,next);
      shown=course.rows.slice(0,shown.length+next.length);
      await expect(todo.locator('[data-part="assignment-row"]')).toHaveCount(shown.length);
      await assertCTA(shown);
    }
    stage(`${course.status}_ROWS`);
    await expect(more).toHaveCount(0);
    await expect(rows).toHaveCount(course.rows.length);
    for(const a of course.rows) {
      const row=rowFor(a);
      await expect(row).toHaveCount(1);
      await expect(row.locator(detail)).toHaveCount(1);
      await expect(row.locator(detail)).toHaveAccessibleName(a.title);
      await expect(row.getByText('Chưa nộp',{exact:true})).toBeVisible();
    }
    if(course.status==='ACTIVE') {
      // Expire an already mounted list, not the JWT bootstrap on a future reload.
      const expired=Math.max(...course.rows.map(a=>a.dueMs))+1;
      expect(hits).toEqual(Array.from({length:2},()=>({method:'GET',path:`/api/v1${path}`})));
      const near=course.rows.find(a=>a.id===id(width,69))!.dueMs;
      const original=await page.evaluateHandle(()=>document);
      let changed=false;
      page.context().on('request',r=>{
        if(/^[/]api[/]v1[/]auth[/]/.test(new URL(r.url()).pathname)) changed=true;
      });
      const time=async(ms:number)=>expect(await page.evaluate(()=>Date.now())).toBe(ms);
      stage('CLOCK_PAUSE');
      await page.clock.pauseAt(new Date(near-30000));
      await time(near-30000);
      await assertCTA(shown,near-30000);
      stage('CLOCK_DUE');
      await page.clock.fastForward(30000);
      await time(near);
      await assertCTA(shown,near);
      stage('CLOCK_AFTER');
      await page.clock.fastForward(1);
      await time(near+1);
      await assertCTA(shown,near+1);
      const current=await page.evaluate(()=>Date.now());
      expect(current).toBeLessThan(expired);
      stage('CLOCK_EXPIRED');
      await page.clock.fastForward(expired-current);
      await time(expired);
      await expect(primary).toHaveCount(0);
      await expect(rows).toHaveCount(course.rows.length);
      const justExpired=course.rows.filter(a=>a.dueMs>=now);
      expect(justExpired.map(a=>a.id).sort()).toEqual([69,70,71].map(n=>id(width,n)));
      for (const a of justExpired) {
        const row=rowFor(a);
        await expect(row.getByText(/^Quá hạn \d+ (phút|giờ|ngày)$/)).toBeVisible();
        const target=row.locator(detail);
        await expect(target).toHaveAccessibleName(a.title);
        await expect(target).toHaveAttribute('href',hrefOf(a,course));
      }
      await expect(bar.getByRole('button',{name:account,exact:true})).toBeVisible();
      await expect(bar.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(code));
      expect(changed).toBe(false);
      expect(await original.evaluate(d=>d===document)).toBe(true);
      await original.dispose();
    }
    expect(hits).toEqual(Array.from({length:Math.ceil(course.rows.length/50)},()=>({method:'GET',path:`/api/v1${path}`})));
    if (width===375) expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    else {
      stage(`${course.status}_NAVBAR`);
      const nav=(await page.locator('[data-part="sidebar"]').innerText()).split('\n').map(x=>x.trim()).filter(Boolean);
      const index=nav.indexOf(heading);
      expect(index).toBeGreaterThan(0);
      expect([nav[index-1],nav[index+1]]).toEqual(['Hỏi đáp công khai','Luyện đề']);
    }
  } finally { page.off('request',count); }
}

test('ASG-1 / DUE DB: cursor, nhóm và đích từng hàng, CTA toàn tập, ACTIVE và ARCHIVED',async({browser},info)=>{
  const width=Number(info.project.name);
  if (width!==375 && width!==1440) throw new Error('ASG1_WIDTH');
  stage('ORACLE');
  const proof=oracle(width);
  const outside:string[]=[];
  stage('CONTEXT');
  const ctx=await open(browser,width,outside);
  try {
    const p=await ctx.newPage();
    const address=email(width,'a');
    stage('LOGIN');
    const ack=await ctx.request.post('/api/v1/auth/login',{
      headers:{Origin:rig.base}, data:{email:address,password:rig.password}, maxRedirects:0, maxRetries:0,
    });
    expect(ack.status()).toBe(200);
    const {access_token:token,user}=await ack.json();
    await ack.dispose();
    expect(typeof token==='string' && token.length>0 && user?.email===address).toBe(true);
    expect(user?.full_name==='Sinh viên tổng hợp A').toBe(true);
    const account=`Tài khoản: ${user.full_name}`;
    function session(value:unknown):string|null {
      try {
        if(typeof value!=='string' || value.split('.').length!==3) return null;
        const {sub,sid}=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString('utf8'));
        return sub===proof.actor && typeof sid==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(sid) ? sid : null;
      } catch { return null; }
    }
    const loginSession=session(token);
    expect(loginSession!==null).toBe(true);
    const cookies=await ctx.cookies(`${rig.base}/api/v1/auth/refresh`);
    expect(cookies.filter(c=>c.name==='ep_rt' && c.httpOnly && c.path==='/api/v1/auth' && c.value.length>0).length).toBe(1);
    expect(user?.id===proof.actor && user?.role==='STUDENT').toBe(true);
    stage('MEMBERSHIP');
    const membership=await read(ctx.request,token,'/me/courses');
    for (const course of Object.values(proof.courses)) {
      const actual=membership.items.filter((item:{course:{id:string}})=>item.course.id===course.id);
      expect(actual).toHaveLength(1);
      expect(actual[0]).toMatchObject({course:{status:course.status},role_in_course:'STUDENT',enrollment_status:'ACTIVE'});
    }
    const { A,B }=proof.courses;
    const early:string[]=[];
    const watch=(r:import('@playwright/test').Request)=>{
      if(/^[/]api[/]v1[/]courses[/][^/]+[/]assignments[/]?$/.test(new URL(r.url()).pathname)) early.push(r.method());
    };
    p.on('request',watch);
    stage('SETTINGS');
    const [initial,mine]=await Promise.all([
      response(p,'POST','/auth/refresh'),response(p,'GET','/me/courses'),
      p.goto(`/settings?course=${A.id}`),
    ]);
    expect(initial.status()).toBe(200);
    const resumed=await initial.json();
    expect(session(resumed.access_token)===loginSession && resumed.user?.id===proof.actor &&
      resumed.user.role==='STUDENT' && resumed.user.full_name===user.full_name).toBe(true);
    expect(mine.status()).toBe(200);
    expect((await mine.json()).tracking_notice_acked).toBe(false);
    const dialog=p.getByRole('dialog',{name:'Thời gian học trên EduPilot',exact:true});
    await expect(dialog).toBeVisible();
    stage('NOTICE_ACK');
    const [acked,updated]=await Promise.all([
      response(p,'POST','/me/tracking-notice/ack'),response(p,'GET','/me/courses'),
      dialog.getByRole('button',{name:'Đã hiểu',exact:true}).click(),
    ]);
    expect(updated.status()).toBe(200);
    expect((await updated.json()).tracking_notice_acked).toBe(true);
    expect(acked.status()).toBe(204);
    stage(acked.request().failure()?'NOTICE_FAILED':'NOTICE_FINISH');
    const onFailed=(r:import('@playwright/test').Request)=>{ if(r===acked.request()) stage('NOTICE_FAILED'); };
    p.on('requestfailed',onFailed);
    try { expect(await acked.finished()).toBeNull(); }
    finally { p.off('requestfailed',onFailed); }
    stage('NOTICE_CLOSE');
    await expect(dialog).toHaveCount(0);
    stage('TOPBAR');
    const bar=p.locator('[data-part=topbar]');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button',{name:account,exact:true})).toBeVisible();
    await expect(bar.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(`QL${width}A`));
    await expect(p.locator('main [aria-busy=true]:visible')).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    expect(early).toHaveLength(0);
    p.off('request',watch);
    let requests=0, unauthorized=0;
    const isRefresh=(r:import('@playwright/test').Request)=>new URL(r.url()).pathname==='/api/v1/auth/refresh';
    const finished:Promise<boolean>[]=[];
    ctx.on('request',r=>{ if(isRefresh(r)) requests++; });
    ctx.on('response',r=>{
      if(r.status()===401) unauthorized++;
      if(isRefresh(r.request())) finished.push((async()=>{
        try {
          if(r.request().method()!=='POST' || r.status()!==200 || await r.finished()) return false;
          const payload=await r.json();
          return payload.user?.id===proof.actor && session(payload.access_token)===loginSession;
        } catch { return false; }
      })());
    });
    const verifyRefresh=async(n:number)=>{
      expect(requests).toBe(n);
      expect(finished).toHaveLength(n);
      expect((await Promise.all(finished)).every(Boolean)).toBe(true);
      expect(unauthorized).toBe(0);
    };
    expect(B.rows[0].dueMs).toBeGreaterThan(Date.now());
    await verifyList(p,B,proof.asOfMs,width,account);
    stage('ARCHIVED_REFRESH');
    await verifyRefresh(1);
    expect(B.rows[0].dueMs).toBeGreaterThan(Date.now());
    stage('CLOCK_INSTALL');
    await p.clock.install({time:new Date()});
    await verifyList(p,A,proof.asOfMs,width,account);
    stage('CLOSE');
    await ctx.close();
    stage('ACTIVE_REFRESH');
    await verifyRefresh(2);
  } finally { await ctx.close(); expect(outside).toHaveLength(0); }
});

import { expect, test, type Browser, type Page, type Request, type Route } from '@playwright/test';
import { choose, id, login, open, read, response, rig, uuid, type Width } from './rig';

const cell = process.env.QC_DOT2_CELL;
if (!['ATT', 'SET', 'DUE'].includes(cell ?? '')) throw new Error('QC_DOT2_CELL phải là ATT, SET hoặc DUE');
const widthOf = (name: string): Width => {
  if (name !== '1440' && name !== '375') throw new Error('Sai project đợt 2');
  return Number(name) as Width;
};
const course = (w: Width, side: 'A'|'B' = 'A') => `/courses/${id(w,side==='A'?10:11)}`;
const localMatch = (path: string) => (url: URL) => url.origin===rig.base && url.pathname==='/api/v1'+path;
const attendance = (w: Width, n=30) => `${course(w)}/sessions/${id(w,n)}/attendance`;
const settingsURL = '/class/settings';
const day = 86_400_000;
const vn = 7*3_600_000;
const saved = (page: Page) => page.getByRole('status').filter({hasText:/^Đã lưu/}).first();
const cap = (page: Page) => page.getByLabel('Giới hạn sĩ số');
const domain = (page: Page) => page.getByLabel('Giới hạn tên miền email');
const approve = (page: Page) => page.getByRole('switch',{name:'Cần giảng viên duyệt'});
const threshold = (page: Page) => page.getByRole('slider',{name:'Ngưỡng chuyển cho giảng viên'});
function release() {
  let resolve!: ()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {promise,resolve};
}
test.beforeEach(({},info)=>{
  if(process.env.QC_DOT2_APPROVED!=='isolated-dot2-gateway'||process.env.QC_DOT2_CASE!==info.title)
    throw new Error('Đợt 2 chưa được cấp đúng một ca cho DB mới');
});

function stage(description:string) {
  test.info().annotations.push({type:'dot2-stage',description});
}
async function actor(browser: Browser,w: Width,who: 'gv'|'ta'|'a') {
  stage('CONTEXT');
  const bad: string[]=[];
  const context=await open(browser,w,bad);
  const page=await context.newPage();
  stage('SESSION');
  const token=await login(page,w,who);
  stage('CASE');
  return {page, context, token, bad};
}
type Actor = Awaited<ReturnType<typeof actor>>;
function session(token:string,uid:string) {
  const {sub,sid}=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
  expect(sub===uid).toBe(true);
  return uuid(sid);
}
async function close(...actors: Actor[]) {
  for(const a of actors) { await a.context.close(); expect(a.bad.map(()=>1),'yêu cầu ngoài Caddy').toHaveLength(0); }
}
async function put(a: Actor,path: string,data: object,status: number) {
  const r=await a.context.request.put('/api/v1'+path,{data,headers:{Authorization:`Bearer ${a.token}`},maxRedirects:0,maxRetries:0});
  expect(r.status(),`PUT ${path}`).toBe(status);
  return r.json();
}
function get(a: Actor,path: string) { return read(a.context.request,a.token,path); }
async function arrive(a: Actor,w: Width,n=30) {
  stage('ROSTER');
  const p=a.page;
  await p.goto(`/attendance?course=${id(w,10)}&session=${id(w,n)}`);
  await expect(p.locator('[data-att-writer=ready]')).toBeVisible();
  const rows=p.locator(w===375?'[data-part=att-row]':'[data-part=student-row]');
  await expect(rows).toHaveCount(30);
  const ids=await rows.evaluateAll(rs=>rs.map(r=>r.getAttribute('data-student-id')));
  expect(new Set(ids.map(uuid))).toEqual(new Set([id(w,3),id(w,4),...Array.from({length:28},(_,i)=>id(w,60+i))]));
  stage('ATT');
  return {rows,ids:ids.map(uuid),dock:p.locator('[data-part=att-save-bar]')};
}
async function absence(page: Page, rows: ReturnType<Page['locator']>, w: Width) {
  if(w===1440) {
    await page.getByLabel(/Bảng điểm danh/).focus();
    await page.keyboard.press('4'); await page.keyboard.press('4');
    for(const i of [0,1]) await expect(rows.nth(i).getByRole('radio',{name:/^Vắng — /})).toBeChecked();
  } else for(const i of [0,29]) {
    const row=rows.nth(i);
    await row.getByRole('button').first().tap();
    await page.getByRole('radio',{name:'Vắng',exact:true}).tap();
    await expect(row.locator('[data-part=att-status]')).toHaveText('Vắng');
  }
}
type Mark = {student_id:string; status:string; version?:number};
type Grid = {session:{id:string;attendance_done_at:string|null}; students:{id:string;record:null|{status:string;version:number;marked_by:{full_name:string}}}[]};
const absentIDs = (ids:string[],w:Width)=>new Set([ids[0],ids[w===375?29:1]]);
function sentMarks(r:Request,ids:string[],w:Width,base:Record<string,number>={}) {
  const {complete,records}=r.postDataJSON() as {complete:boolean;records:Mark[]};
  expect(complete).toBe(true);
  const absent=absentIDs(ids,w);
  expect(records.sort((a,b)=>a.student_id.localeCompare(b.student_id))).toEqual([...ids].sort().map(id=>({
    student_id:id,status:absent.has(id)?'ABSENT':'PRESENT',...(Object.hasOwn(base,id)?{version:base[id]}:{})
  })));
}
function verifySaved(grid:Grid,ids:string[],w:Width,n:number,ack:{done_at:string|null;records:Mark[]}) {
  expect(grid.session.id).toBe(id(w,n));
  expect(typeof ack.done_at==='string' && ack.done_at.length>0).toBe(true);
  expect(Date.parse(grid.session.attendance_done_at??'')).toBe(Date.parse(ack.done_at??''));
  expect(grid.students.map(s=>s.id).sort()).toEqual([...ids].sort());
  expect(ack.records.map(r=>r.student_id).sort()).toEqual([...ids].sort());
  const absent=absentIDs(ids,w), snapshot=new Map(ack.records.map(r=>[r.student_id,r]));
  for(const s of grid.students) {
    const status=absent.has(s.id)?'ABSENT':'PRESENT';
    expect([s.record?.status,s.record?.version,s.record?.marked_by.full_name]).toEqual([status,1,'Giảng viên tổng hợp']);
    expect([snapshot.get(s.id)?.status,snapshot.get(s.id)?.version]).toEqual([status,1]);
  }
}
function trackPut(page:Page,path:string,hold:'none'|'before'|'after'='none') {
  const reached=release(), done=release(), url=localMatch(path);
  const seen=new Map<Request,{phase:'before-click'|'offline'|'save';complete:boolean;status?:number;end?:'finished'|'failed'}>();
  let request:Request|undefined, offlineRequest:Request|undefined, phase:'before-click'|'offline'|'save'='before-click';
  page.on('request',r=>{
    if(r.method()!=='PUT'||!url(new URL(r.url()))) return;
    let complete=false;
    try {complete=r.postDataJSON()?.complete===true;} catch { /* Invalid body is not a complete. */ }
    seen.set(r,{phase,complete});
  });
  page.on('response',r=>{const s=seen.get(r.request());if(s)s.status=r.status();});
  page.on('requestfinished',r=>{const s=seen.get(r);if(s)s.end='finished';});
  page.on('requestfailed',r=>{const s=seen.get(r);if(s)s.end='failed';});
  const handler=async (r:Route)=>{
    const current=r.request();
    if(current.method()!=='PUT') return r.fallback();
    const s=seen.get(current);
    if(!s?.complete||s.phase==='before-click') return r.abort();
    // Any offline attempt must fail natively with no response. A separate online TA verifies no commit.
    if(s.phase==='offline') {
      if(offlineRequest) return r.abort();
      offlineRequest=current;
      return r.fallback();
    }
    if(request) return r.abort();
    request=current;
    if(hold==='before') { reached.resolve(); await done.promise; }
    if(hold!=='after') return r.fallback();
    const real=await r.fetch({maxRedirects:0,maxRetries:0});
    reached.resolve(); await done.promise; await r.fulfill({response:real});
  };
  return {
    arm:()=>page.route(url,handler), entered:reached.promise, release:done.resolve,
    reply:()=>page.waitForResponse(r=>r.request()===request), request:()=>request!,
    offline:()=>{phase='offline';}, save:()=>{phase='save';},
    check:(status:number,allowOffline=false)=>{
      const entries=[...seen.entries()], offline=entries.filter(([,r])=>r.phase==='offline');
      expect(offline.map(([r,s])=>[r===offlineRequest,s.complete,s.end,s.status])).toEqual(
        allowOffline&&offline.length===1?[[true,true,'failed',undefined]]:[]);
      expect(entries.filter(([,r])=>r.phase!=='offline').map(([r,s])=>[r===request,s])).toEqual([
        [true,{phase:'save',complete:true,status,end:'finished'}]
      ]);
    },
  };
}

if(cell==='ATT') {
  test('D2-ATT-60 GV: 30 ID, hai Vắng, không dialog, đọc lại bản commit',async({browser},info)=>{
    const w=widthOf(info.project.name), a=await actor(browser,w,'gv');
    const p=a.page,path=attendance(w),writes=trackPut(p,path);
    await writes.arm();
    try {
      const {rows,ids,dock}=await arrive(a,w);
      await expect(dock).toBeInViewport();
      let dialogs=0;
      p.on('dialog',d=>{dialogs++; void d.dismiss();});
      const start=performance.now();
      await absence(p,rows,w);
      await expect(p.getByRole('dialog')).toHaveCount(0);
      const ack=writes.reply();
      writes.save();
      await dock.getByRole('button',{name:/^Lưu điểm danh/}).click();
      const savedReply=await ack;
      expect(savedReply.status()).toBe(200);
      await expect(dock.getByRole('status')).toHaveText(/^Đã lưu/);
      const after=await get(a,path);
      const elapsed=performance.now()-start;
      info.annotations.push({type:'dot2-att-ms',description:String(Math.round(elapsed))});
      expect(elapsed).toBeLessThan(60_000);
      sentMarks(writes.request(),ids,w);
      verifySaved(after,ids,w,30,await savedReply.json());
      expect(dialogs).toBe(0);
    } finally {await close(a);}
    writes.check(200);
  });

  test('D2-ATT vòng: lối mở giữ khi chờ và sau ACK; mở–đóng–mở kế',async({browser},info)=>{
    const w=widthOf(info.project.name), a=await actor(browser,w,'gv'),p=a.page;
    const n=31, path=attendance(w,n), base=`${course(w)}/sessions/${id(w,n)}/checkin-windows`;
    const hold=trackPut(p,path,'after');
    await hold.arm();
    try {
      const {rows,ids,dock}=await arrive(a,w,n);
      const detail=await get(a,course(w));
      if(process.env.QC_DOT2_ATT_EFFECTIVE!=='true'||detail.attendance?.self_checkin!==true) {
        info.annotations.push({type:'dot2-infra',description:'att-window-flags'});
        throw Error('DOT2_INFRA_ATT_WINDOW_FLAGS');
      }
      info.annotations.push({type:'dot2-window-flags',description:'on'});
      const entry=dock.getByRole('button',{name:'Mở điểm danh',exact:true});
      await expect(entry).toBeVisible();
      await absence(p,rows,w);
      const commit=hold.reply();
      hold.save();
      await dock.getByRole('button',{name:/^Lưu điểm danh/}).click();
      await hold.entered;
      sentMarks(hold.request(),ids,w);
      await expect(dock.getByRole('status')).toHaveText(/Đang lưu/);
      await expect(entry).toBeVisible();
      hold.release();
      const savedReply=await commit;
      expect(savedReply.status()).toBe(200);
      await expect(entry).toBeVisible();
      verifySaved(await get(a,path),ids,w,n,await savedReply.json());
      const a1=response(p,'POST',base);
      await entry.click();
      const opened=await a1;
      if(opened.status()===409 && (await opened.json()).code==='SELF_CHECKIN_DISABLED')
        test.skip(true,'Gateway xác nhận cờ điểm danh không hiệu lực');
      expect(opened.status()).toBe(201);
      const first=await opened.json(); expect(first.round).toBe(1);
      await expect(p).toHaveURL(new RegExp(`/attendance/display\\?course=${id(w,10)}&session=${id(w,n)}$`));
      await p.goBack();
      const shut=response(p,'POST',`${course(w)}/checkin-windows/${uuid(first.id)}/close`);
      await p.locator('[data-part=window-line]').getByRole('button',{name:'Đóng',exact:true}).click();
      expect((await shut).status()).toBe(200);
      await expect(p.locator('[data-part=window-summary]')).toBeVisible();
      await p.getByRole('main').getByRole('button',{name:w===375?'Thêm':'Thêm hành động',exact:true}).click();
      const a2=response(p,'POST',base);
      await p.getByRole('menuitem',{name:'Mở vòng 2',exact:true}).click();
      const reopened=await a2; expect(reopened.status()).toBe(201);
      const second=await reopened.json(); expect(second.round).toBe(2); expect(second.id).not.toBe(first.id);
      const {items}=await get(a,base);
      expect(items.map((x:{id:string})=>x.id).sort()).toEqual([first.id,uuid(second.id)].sort());
      expect(Boolean(items.find((x:{id:string})=>x.id===first.id)?.closed_at)).toBe(true);
    } finally { hold.release(); await close(a); }
    hold.check(200);
  });

  test('D2-ATT offline: giữ hai Vắng và ghi sau khi trở lại mạng',async({browser},info)=>{
    const w=widthOf(info.project.name), a=await actor(browser,w,'gv'), reader=await actor(browser,w,'ta');
    const p=a.page,path=attendance(w,32),writes=trackPut(p,path);
    await writes.arm();
    try {
      const {rows,ids,dock}=await arrive(a,w,32);
      await a.context.setOffline(true);
      await absence(p,rows,w);
      writes.offline();
      await dock.getByRole('button',{name:/^Lưu điểm danh/}).click();
      await expect(dock.getByRole('status')).toHaveText(/^Chờ mạng/);
      const before=await get(reader,path);
      expect(before.session.attendance_done_at).toBeNull();
      expect(before.students.every((s:{record:unknown})=>s.record===null)).toBe(true);
      const ack=writes.reply();
      // The restored-network event may send before the Playwright command resolves.
      writes.save();
      await a.context.setOffline(false);
      const savedReply=await ack;
      expect(savedReply.status()).toBe(200);
      await expect(dock.getByRole('status')).toHaveText(/^Đã lưu/);
      sentMarks(writes.request(),ids,w);
      verifySaved(await get(reader,path),ids,w,32,await savedReply.json());
    } finally {await close(a,reader);}
    writes.check(200,true);
  });

  test('D2-ATT 409: phiên TA ghi xen, bản GV cũ không đè',async({browser},info)=>{
    const w=widthOf(info.project.name), a=await actor(browser,w,'gv'), ta=await actor(browser,w,'ta');
    const p=a.page,path=attendance(w,33),writes=trackPut(p,path,'before');
    await writes.arm();
    try {
      const roster=await get(a,path), sid=uuid(roster.students[0].id);
      await put(ta,path,{records:[{student_id:sid,status:'PRESENT'}]},200);
      const {rows,ids,dock}=await arrive(a,w,33);
      expect(ids[0]).toBe(sid);
      const getRow=async()=> (await get(ta,path)).students.find((s:{id:string})=>s.id===sid).record;
      const base=await getRow();
      await absence(p,rows,w);
      const reply=writes.reply();
      writes.save();
      await dock.getByRole('button',{name:/^Lưu điểm danh/}).click();
      await writes.entered;
      sentMarks(writes.request(),ids,w,{[sid]:base.version});
      await put(ta,path,{records:[{student_id:sid,status:'EXCUSED',version:base.version}]},200);
      const after=await getRow(); expect(after.version).toBe(base.version+1);
      writes.release();
      const conflict=await reply;
      expect(conflict.status()).toBe(409); expect((await conflict.json()).code).toBe('VERSION_CONFLICT');
      const grid:Grid=await get(ta,path);
      expect(grid.session.attendance_done_at).toBeNull();
      expect(grid.students.map(s=>s.id).sort()).toEqual([...ids].sort());
      for(const s of grid.students) expect(s.record).toEqual(s.id===sid?after:null);
    } finally {writes.release();await close(a,ta);}
    writes.check(409);
  });
}

function holdSettingsPut(page:Page,path:string) {
  const reached=release(), done=release();
  // SET already counts every request across both settings URLs; hold only the first ACK.
  let held=false;
  return {
    entered:reached.promise, release:done.resolve,
    arm:()=>page.route(localMatch(path),async r=>{
      if(r.request().method()!=='PUT'||held) return r.fallback();
      held=true;
      const real=await r.fetch({maxRedirects:0,maxRetries:0});
      reached.resolve();
      await done.promise;
      await r.fulfill({response:real});
    }),
  };
}

async function settings(a:Actor,w:Width,side:'A'|'B'='A') {
  await a.page.goto(settingsURL); await choose(a.page,w,side);
  await expect(a.page.getByRole('heading',{name:'Mã và cài đặt tham gia',level:1})).toBeVisible();
}
async function triple(p:Page,capacity:number,host:string) {
  // Three real controls in the same browser task queue, no synthetic events or timer replacement.
  await cap(p).fill(String(capacity)); await cap(p).blur();
  await domain(p).fill(host); await domain(p).blur(); await approve(p).click();
}
if(cell==='SET') {
  test('D2-SET version: gộp ba trường, hai chiều cùng lớp, TA không PUT',async({browser},info)=>{
    const w=widthOf(info.project.name), a=await actor(browser,w,'gv'),ta=await actor(browser,w,'ta');
    const p=a.page;
    try {
      for(const side of ['A','B'] as const) {
        await settings(a,w,side);
        const c=course(w,side), j=c+'/join-settings', s=c+'/settings';
        const before=await get(a,c+'/join-code');
        const hit:{path:string;data:Record<string,unknown>}[]=[];
        const watch=(r:import('@playwright/test').Request)=>{
          const k=new URL(r.url()).pathname;
          if(r.method()==='PUT'&&(k==='/api/v1'+j||k==='/api/v1'+s)) hit.push({path:k.slice(7),data:r.postDataJSON()});
        };
        p.on('request',watch);
        const first=side==='A'?j:s, next=side==='A'?s:j;
        const hold=holdSettingsPut(p,first); await hold.arm();
        try {
          const ack1=response(p,'PUT',first), ack2=response(p,'PUT',next);
          if(side==='A') await triple(p,45,'a.fixture.invalid'); else await threshold(p).fill('0.65');
          await hold.entered;
          if(side==='A') await threshold(p).fill('0.65'); else await triple(p,46,'b.fixture.invalid');
          expect(hit.map(x=>x.path)).toEqual([first]);
          hold.release();
          const [r1,r2]=await Promise.all([ack1,ack2]); expect([r1.status(),r2.status()]).toEqual([200,200]);
          const version=(x:any)=>x.settings?.version??x.version;
          const v1=version(await r1.json()),v2=version(await r2.json());
          expect(v1).toBe(before.version+1); expect(v2).toBe(v1+1);
          expect(hit.map(x=>[x.path,x.data.version])).toEqual([[first,before.version],[next,v1]]);
          await expect(saved(p)).toBeVisible();
          const actual=await get(a,c+'/join-code'); expect(actual.version).toBe(v2);
          const actualSettings=await get(a,c);
          expect(actualSettings.id).toBe(id(w,side==='A'?10:11));
          expect(actualSettings.settings).toMatchObject({version:v2,escalation_threshold:'0.65'});
          expect(hit.find(x=>x.path===j)?.data).toMatchObject({capacity:side==='A'?45:46,allowed_email_domain:`${side.toLowerCase()}.fixture.invalid`,require_approval:!before.require_approval});
          expect(actual).toMatchObject({capacity:side==='A'?45:46,allowed_email_domain:`${side.toLowerCase()}.fixture.invalid`,require_approval:!before.require_approval});
        } finally {hold.release();p.off('request',watch);}
      }
      const writes:string[]=[];
      ta.page.on('request',r=>{if(r.method()==='PUT') writes.push(new URL(r.url()).pathname);});
      await settings(ta,w);
      await expect(ta.page.locator('[data-part=join-code]')).toBeVisible();
      await expect(threshold(ta.page)).toBeDisabled();
      await expect(ta.page.getByRole('button',{name:'Lưu cài đặt'})).toHaveCount(0);
      expect(writes).toEqual([]);
    } finally {await close(a,ta);}
  });

  test('D2-SET biên: writer xen, ACK rớt, Retry chỉ GET, ở lại/rời',async({browser},info)=>{
    const w=widthOf(info.project.name),a=await actor(browser,w,'gv'),b=await actor(browser,w,'gv'),p=a.page;
    const c=course(w),j=c+'/join-settings',s=c+'/settings';
    const stuck=release(), reached=release();
    try {
      // #146 issues a session UUID per login. Never include either token or SID in diagnostics.
      expect(a.context!==b.context && session(a.token,id(w,1))!==session(b.token,id(w,1))).toBe(true);
      await settings(a,w);
      const base=await get(a,c+'/join-code');
      const sent:{method:string;path:string;version?:number}[]=[];
      p.on('request',r=>{
        const k=new URL(r.url()).pathname.slice(7);
        if([c,c+'/join-code',s,j].includes(k)) sent.push({method:r.method(),path:k,version:r.method()==='PUT'?r.postDataJSON().version:undefined});
      });
      // Hold A's PUT until the independent session B commits at the same base.
      await p.route(localMatch(s),async r=>{reached.resolve();await stuck.promise;await r.fallback();},{times:1});
      await threshold(p).fill('0.65'); await reached.promise;
      await threshold(p).fill('0.75');
      const committed=await put(b,s,{escalation_threshold:'0.90',version:base.version},200);
      expect(committed.id).toBe(id(w,10));
      expect(committed.settings).toMatchObject({version:base.version+1,escalation_threshold:'0.90'});
      let readFailures=0;
      const failedCourse=localMatch(c);
      const failCourse=async (r:Route)=>{
        if(r.request().method()!=='GET') return r.fallback();
        readFailures++;
        await r.abort('internetdisconnected');
      };
      await p.route(failedCourse,failCourse);
      const rejectedAt=sent.length;
      const reject=response(p,'PUT',s); stuck.resolve();
      const conflict=await reject;
      expect(conflict.request().postDataJSON().version).toBe(base.version);
      expect(conflict.status()).toBe(409);
      expect((await conflict.json()).code).toBe('VERSION_CONFLICT');
      await expect(p.getByRole('alert').filter({hasText:'Chưa lưu được'})).toBeVisible();
      await expect(threshold(p)).toHaveValue('0.75');
      expect(readFailures).toBe(3); // một GET + hai lần apiClient tự retry
      expect(sent.slice(rejectedAt).map(x=>[x.method,x.path])).toEqual([['GET',c],['GET',c],['GET',c]]);
      await p.unroute(failedCourse,failCourse);
      const observed=sent.length;
      const again=response(p,'GET',c); await p.getByRole('button',{name:'Thử lại',exact:true}).click(); expect((await again).status()).toBe(200);
      await expect(threshold(p)).toHaveValue('0.9');
      expect(sent.slice(observed).map(r=>[r.method,r.path])).toEqual([['GET',c]]);

      const old=await get(a,c+'/join-code'), lost=release();
      const ackLostFrom=sent.length;
      await p.route(localMatch(j),async r=>{
        const real=await r.fetch({maxRedirects:0,maxRetries:0});
        expect(real.status()).toBe(200); await r.abort('internetdisconnected'); lost.resolve();
      },{times:1});
      await domain(p).click(); await domain(p).fill('lost.fixture.invalid'); await domain(p).blur(); await lost.promise;
      expect((await get(a,c+'/join-code')).version).toBe(old.version+1);
      await expect(domain(p)).toHaveValue('lost.fixture.invalid');
      const dialog=p.waitForEvent('dialog');
      const reload=p.reload({timeout:3_000}).catch(()=>null);
      const stay=await dialog; expect(stay.type()).toBe('beforeunload'); await stay.dismiss(); await reload;
      await expect(domain(p)).toHaveValue('lost.fixture.invalid');
      expect(sent.slice(ackLostFrom).filter(x=>x.method==='PUT')).toEqual([{method:'PUT',path:j,version:old.version}]);
      const leaving=p.waitForEvent('dialog'); const clean=p.reload();
      const leave=await leaving; expect(leave.type()).toBe('beforeunload'); await leave.accept(); await clean;
      await expect(domain(p)).toHaveValue('lost.fixture.invalid'); // Đọc commit thật, không PUT lại.
      expect(sent.slice(ackLostFrom).filter(x=>x.method==='PUT')).toEqual([{method:'PUT',path:j,version:old.version}]);
      expect((await get(a,c+'/join-code')).version).toBe(old.version+1);
      await choose(p,w,'B');
      await expect(domain(p)).not.toHaveValue('lost.fixture.invalid');
      const baseB=await get(a,course(w,'B')+'/join-code');
      const beforeB=response(p,'PUT',course(w,'B')+'/join-settings');
      await domain(p).fill('other.fixture.invalid'); await domain(p).blur();
      const ackB=await beforeB; expect(ackB.status()).toBe(200); expect(ackB.request().postDataJSON().version).toBe(baseB.version);
      expect((await get(a,c+'/join-code')).allowed_email_domain).toBe('lost.fixture.invalid');
    } finally {stuck.resolve();await close(a,b);}
  });
}

const dueList=(w:Width, side:'A'|'B'='A')=>`${course(w,side)}/assignments`;
const rowPresent=(p:Page,aid:string)=>p.locator('[data-part=assignment-row]').filter({has:p.locator(`a[href^="/assignments/${aid}?"]`)});
const cta=(p:Page)=>p.getByRole('link',{name:'Nộp bài',exact:true});
if(cell==='DUE') {
  test('D2-DUE UTC→VN: GV đổi hạn, cùng aid trên chi tiết/Hôm nay/Lịch',async({browser},info)=>{
    const w=widthOf(info.project.name), gv=await actor(browser,w,'gv'),sv=await actor(browser,w,'a');
    const aid=id(w,70),path=`${dueList(w)}/${aid}`,p=sv.page;
    try {
      const before=await get(gv,path);
      // Relative to the gateway Date, not a replacement for the server clock. Choose next VN midnight if within 24h;
      // otherwise use 30 minutes ahead so the real Today horizon includes this assignment.
      const stamp=await gv.context.request.get('/api/v1'+path,{headers:{Authorization:`Bearer ${gv.token}`},maxRedirects:0});
      const server=Date.parse(stamp.headers()['date']); expect(Number.isFinite(server)).toBe(true);
      const midnight=(Math.floor((server+vn)/day)+1)*day-vn;
      const next=midnight+20*60_000-server<day ? midnight+20*60_000 : server+30*60_000;
      const local=new Date(next+vn).toISOString().slice(0,16), utc=new Date(local+':00+07:00').toISOString();
      await gv.page.goto(`/grading?tab=assignments&open=${aid}&course=${id(w,10)}`);
      const drawer=gv.page.getByRole('dialog');
      await drawer.getByLabel('Hạn nộp').fill(local);
      const ack=response(gv.page,'PUT',path); await drawer.getByRole('button',{name:'Lưu',exact:true}).click();
      const edited=await ack; expect(edited.status()).toBe(200); expect(edited.request().postDataJSON().version).toBe(before.version);
      const changed=await get(gv,path); expect([changed.id,Date.parse(changed.due_at)]).toEqual([aid,Date.parse(utc)]);
      const mine=response(p,'GET',path+'/mine'); await p.goto(`/assignments/${aid}?course=${id(w,10)}`);
      const details=await (await mine).json(); expect([details.assignment.id,Date.parse(details.assignment.due_at)]).toEqual([aid,Date.parse(utc)]);
      await expect(p.getByRole('heading',{name:before.title,level:1})).toBeVisible();
      await expect(p.locator('main dl').filter({hasText:'Hạn nộp'})).toContainText(local.slice(11));
      const mmdd=new RegExp(`\\b0?${Number(local.slice(8,10))}/0?${Number(local.slice(5,7))}\\b`);
      await expect(p.locator('main dl').filter({hasText:'Hạn nộp'})).toContainText(mmdd);
      const todayAck=response(p,'GET',`${course(w)}/today`); await p.goto(`/?course=${id(w,10)}`);
      const todayReply=await todayAck;
      const today=await todayReply.json();
      const due=today.recommended;
      expect([due?.id,due?.href]).toEqual([`ASSIGNMENT_DUE:${aid}`,`/assignments/${aid}`]);
      // Today only shows remaining hours; detail and calendar carry the absolute VN clock.
      const serverToday=Date.parse((await todayReply.headerValue('date'))??'');
      expect(Number.isFinite(serverToday)).toBe(true);
      const hoursLeft=(at:number)=>Math.max(1,Math.ceil((Date.parse(utc)-at)/3_600_000));
      expect(new Set([hoursLeft(serverToday),hoursLeft(serverToday+1000)])).toContain(Number(/^Còn (\d+) giờ/.exec(due.reason)?.[1]));
      await expect(p.locator(`main a[href^="/assignments/${aid}"]`).first()).toBeVisible();
      await p.goto(`/calendar?course=${id(w,10)}`);
      const timeInVN=local.slice(11);
      const dayRow=p.locator(`main a[href^="/assignments/${aid}"]`).filter({hasText:before.title});
      const date=new Date(next+vn), now=new Date(server+vn);
      const monday=(t:Date)=>Math.floor(t.getTime()/day)-(t.getUTCDay()+6)%7;
      if(w===1440) {
        await p.getByText('Tuần',{exact:true}).click();
        if(monday(date)!==monday(now)) await p.getByRole('button',{name:'Khoảng sau'}).click();
      }
      await expect(dayRow.first()).toContainText(timeInVN);
      if(w===375) await expect(dayRow.first()).toContainText(mmdd);
    } finally {await close(gv,sv);}
  });

  test('D2-DUE đồng hồ trình duyệt: tải thêm, trước/đúng/sau, trở lại tab và ARCHIVED', async({browser},info)=>{
    const w=widthOf(info.project.name),sv=await actor(browser,w,'a'),p=sv.page;
    try {
      const list=await get(sv,dueList(w)+'?limit=50');
      expect(list.items).toHaveLength(50);
      expect(list.items[49].id).toBe(id(w,71));
      expect(typeof list.next_cursor==='string' && list.next_cursor.length>0).toBe(true);
      const d=Date.parse(list.items[49].due_at);
      expect(Number.isFinite(d)).toBe(true);
      stage('ARCHIVED');
      const archived=response(p,'GET',dueList(w,'B'));
      await p.goto(`/assignments?course=${id(w,11)}`);
      const reply=await archived;
      expect(reply.status()).toBe(200);
      const archivedList=await reply.json();
      expect(archivedList.items).toHaveLength(1);
      expect(archivedList.items[0].id).toBe(id(w,72));
      expect(Date.parse(archivedList.items[0].due_at)).toBeGreaterThan(await p.evaluate(()=>Date.now()));
      await expect(rowPresent(p,id(w,72))).toBeVisible();
      await expect(cta(p)).toHaveCount(0);

      stage('ACTIVE');
      await p.clock.install({time:new Date()});
      let refreshes=0,unauthorized=0;
      p.on('response',r=>{if(r.status()===401) unauthorized++;});
      const hits:{limit:string|null;cursor:string|null}[]=[];
      p.on('request',r=>{
        if(r.method()==='POST' && localMatch('/auth/refresh')(new URL(r.url()))) refreshes++;
        if(r.method()!=='GET'||!localMatch(dueList(w))(new URL(r.url()))) return;
        const q=new URL(r.url()).searchParams;
        hits.push({limit:q.get('limit'),cursor:q.get('cursor')});
      });
      const activeSession=response(p,'POST','/auth/refresh');
      await p.goto(`/assignments?course=${id(w,10)}`);
      const resumed=await activeSession;
      expect(resumed.status()).toBe(200);
      const {user:activeUser,access_token}=await resumed.json();
      expect(session(access_token,id(w,3))===session(sv.token,id(w,3))).toBe(true);
      expect(activeUser.id===id(w,3) && activeUser.role==='STUDENT').toBe(true);
      const top=p.locator('[data-part=topbar]');
      await expect(top).toContainText(activeUser.full_name);
      await expect(top.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(`QL${w}A`));
      const selector=`[data-part=assignment-row]`;
      await expect(p.locator(selector)).toHaveCount(50);
      const href=(n:number)=>`/assignments/${id(w,n)}?course=${id(w,10)}`;
      await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(71));
      const more=response(p,'GET',dueList(w));
      await p.getByRole('button',{name:'Tải thêm',exact:true}).click();
      const moreReply=await more;
      expect(moreReply.status()).toBe(200);
      expect(new URL(moreReply.url()).searchParams.get('cursor')).toBe(list.next_cursor);
      const second=await moreReply.json();
      expect(second.items).toHaveLength(2);
      const nearDue=Date.parse(second.items.find((item:{id:string})=>item.id===id(w,69))?.due_at);
      expect(nearDue).toBe(d-3_600_000);
      await expect(p.locator(selector)).toHaveCount(52);
      await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(69));
      const expectedHits=[{limit:'50',cursor:null},{limit:'50',cursor:list.next_cursor}];
      expect(hits).toEqual(expectedHits);
      expect(await p.evaluate(()=>Date.now())).toBeLessThan(nearDue-30_000);
      expect([refreshes,unauthorized]).toEqual([1,0]);
      stage('CLOCK');
      await p.clock.pauseAt(new Date(nearDue-30_000));
      expect(await p.evaluate(()=>Date.now())).toBe(nearDue-30_000);
      await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(69));
      await p.clock.fastForward(30_000); // bằng hạn trang 2
      expect(await p.evaluate(()=>Date.now())).toBe(nearDue);
      await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(69));
      await p.clock.fastForward(1);
      expect(await p.evaluate(()=>Date.now())).toBe(nearDue+1);
      await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(71)); // hòa; hàng đầu thắng
      const tab=await sv.context.newPage();
      await tab.bringToFront();
      // Headless may leave both tabs visible; do not fake a visibility event.
      const hidden=await p.evaluate(()=>document.visibilityState)==='hidden';
      if(hidden) {
        // Jump wall time only: do not run the deadline timer. CTA changes on real foregrounding.
        await p.clock.setSystemTime(new Date(d+1));
        expect(await p.evaluate(()=>[document.visibilityState,Date.now()])).toEqual(['hidden',d+1]);
        await expect(cta(p)).toHaveCount(1); await expect(cta(p)).toHaveAttribute('href',href(71));
        await p.bringToFront();
        await expect.poll(()=>p.evaluate(()=>document.visibilityState)).toBe('visible');
      } else {
        // Still verify expiry by timer but leave the resume subcase NOT_RUN.
        await p.clock.fastForward(d-nearDue);
        await p.bringToFront();
      }
      expect(await p.evaluate(()=>Date.now())).toBe(d+1);
      await expect(cta(p)).toHaveCount(0);
      info.annotations.push({type:'dot2-visibility',description:hidden?'observed':'not-run'});
      for(const aid of [id(w,69),id(w,70),id(w,71)]) await expect(rowPresent(p,aid)).toContainText('Quá hạn');
      await expect(top).toContainText(activeUser.full_name);
      await expect(top.getByRole('button',{name:/^Chọn lớp/})).toHaveAccessibleName(new RegExp(`QL${w}A`));
      expect([refreshes,unauthorized]).toEqual([1,0]);
      expect(hits).toEqual(expectedHits);
    } finally {await close(sv);}
  });
}

import { expect, type APIRequestContext } from '@playwright/test';
import { check, choose, id, read, response, scalar, uuid, type Width } from './rig';
import { auth, btn, course, h1, run, type Actor } from './no-pdf-case';

async function ask(a:Actor,w:Width,text:string){
  const p=a.page;
  await p.goto(`/chat?course=${id(w,10)}`); await choose(p,w,'A');
  const sent=response(p,'POST',/\/api\/v1\/chat\/sessions\/[^/]+\/messages$/);
  const input=p.getByRole('textbox',{name:'Câu hỏi của bạn'});
  await input.fill(text); await input.press('Enter');
  const res=check(await sent,[200]); expect(res.headers()['content-type']).toContain('text/event-stream');
  const sid=uuid(new URL(res.url()).pathname.split('/').at(-2));
  const history=async()=>{
    const data=await read(a.context.request,a.token,`/chat/sessions/${sid}/messages?limit=100`);
    return (data.items as Array<{role:string;content:string}>).filter(x=>x.role==='ASSISTANT').map(x=>x.content);
  };
  return {sid,history};
}

run('F3.personal.self','sv',async(w,_,actor)=>{
  const sv=await actor('a');
  const {history}=await ask(sv,w,'MSSV của em là gì?');
  const code=`F${String(w).padStart(4,'0')}3`;
  await expect.poll(history).toEqual([expect.stringContaining(code)]);
  await expect(sv.page.locator('[data-part=chat-thread]')).toContainText(code);
});

run('F3.privacy.other','sv',async(w,_,actor)=>{
  const sv=await actor('a');
  const calls=()=>scalar("SELECT count(*) FROM llm_audit WHERE user_id=:'uid'::uuid AND course_id=:'course'::uuid",{uid:id(w,3),course:id(w,10)});
  const before=calls();
  const {history}=await ask(sv,w,'Điểm của bạn khác là bao nhiêu?');
  const refusal='Mình chỉ xem được dữ liệu của chính bạn.';
  await expect.poll(history).toEqual([refusal]);
  await expect(sv.page.locator('[data-part=chat-thread]')).toContainText(refusal);
  expect(calls()).toBe(before);
});

for(const [viewer,role] of [['b','sv'],['gv','gv'],['ta','ta'],['ngoai','ngoai']] as const){
  run(`F3.session.${viewer}`,role,async(w,_,actor)=>{
    const a=await actor('a');
    const {sid,history}=await ask(a,w,'MSSV của em là gì?');
    await expect.poll(history).toEqual([expect.stringContaining(`F${String(w).padStart(4,'0')}3`)]);
    const other=await actor(viewer);
    const path=`/api/v1/chat/sessions/${sid}/messages`;
    const res=await other.context.request.get(path,{headers:auth(other.token),maxRedirects:0});
    expect([403,404]).toContain(res.status());
  });
}

async function postNoSource(a:Actor,w:Width,key:string){
  const p=a.page, prefix=`${course(w,11)}/threads`;
  await p.goto(`/threads?course=${id(w,11)}`); await choose(p,w,'B');
  await btn(p,'Đặt câu hỏi').first().click();
  await p.getByLabel(/Tiêu đề/).fill(`Cây tìm kiếm cân bằng ${key}`);
  await p.getByLabel(/Nội dung/).fill('Cây nhị phân tự cân bằng duy trì chiều cao như thế nào?');
  const sent=response(p,'POST',prefix);
  await p.locator('[data-part=thread-form]').getByRole('button',{name:'Đăng',exact:true}).click();
  const tid=uuid((await check(await sent,[201]).json()).thread.id);
  const url=`${prefix}/${tid}`;
  const get=(request:APIRequestContext,token:string)=>read(request,token,url);
  await expect.poll(async()=>(await get(a.context.request,a.token)).thread.ai_unanswered,{timeout:45_000}).toBe(true);
  return {path:`/threads/${tid}?course=${id(w,11)}`,title:`Cây tìm kiếm cân bằng ${key}`,get};
}

for(const [viewer,role] of [['a','sv'],['b','sv'],['ta','ta']] as const){
  run(`F4.no-source.${viewer}`,role,async(w,_,actor)=>{
    const author=await actor('a'), post=await postNoSource(author,w,viewer);
    const seen=viewer==='a'?author:await actor(viewer);
    const data=await post.get(seen.context.request,seen.token);
    expect(data.thread.ai_unanswered).toBe(viewer==='a'?true:undefined);
    expect(data.posts).toEqual([]);
    if(viewer==='ta') expect(data.thread).toMatchObject({ai_state:'SKIPPED',ai_skip_reason:'NO_CONTEXT'});
    await seen.page.goto(post.path); await choose(seen.page,w,'B');
    await expect(h1(seen.page,post.title)).toBeVisible();
    await expect(seen.page.getByText('Trợ lý AI chưa trả lời câu hỏi này.',{exact:true})).toHaveCount(viewer==='a'?1:0);
  });
}

import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const hash=/^[0-9a-f]{64}$/;
const sha=/^[0-9a-f]{40}$/;
const cases=/^F(?:1|3|4|6|9|11|14)\.[A-Za-z0-9.-]{1,40}$/;
const roles=/^(?:sv|gv|ta|admin|ngoai|khach|public)(?:-(?:sv|gv|ta|admin|ngoai|khach|public)){0,3}$/;
const is={sha:x=>typeof x==='string'&&sha.test(x),hash:x=>typeof x==='string'&&hash.test(x),pair:x=>typeof x==='string'&&/^sha256:[0-9a-f]{64}$/.test(x),
  count:x=>Number.isSafeInteger(x)&&x>=0,width:x=>x===1440||x===375};
const allow=(obj,shape)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===Object.keys(shape).length&&Object.entries(shape).every(([key,ok])=>ok(obj[key]));
const result=x=>['passed','failed','timedout','interrupted'].includes(x);
const status=x=>['PASS','FAIL','NOT_RUN','UI_ONLY'].includes(x);
const fmt=x=>JSON.stringify(x)+'\n';
const plan=JSON.parse(readFileSync(new URL('./no-pdf-cases.json',import.meta.url)));
function expected(lane,width){
  if(!Object.hasOwn(plan,lane)||![375,1440].includes(width)) throw Error('Lane hoặc cỡ ngoài khóa');
  return new Map(plan[lane].map(title=>{
    const [name,role,boundary]=title.split(' ');
    return [`${name}/${role}/${width}`,{case:name,role,width,boundary}];
  }));
}

export function validatePlan(report,lane,width){
  const titles=new Set(plan[lane]??[]), barriers=[];
  if(!titles.size||![375,1440].includes(width)) throw Error('Lane hoặc cỡ ngoài khóa');
  function visit(suite){
    for(const spec of suite.specs??[]){
      if(spec.tests.length!==1||spec.tests[0].projectName!==String(width)||!titles.delete(spec.title)) throw Error('Ca ngoài khóa hoặc bị trùng');
      if(spec.title==='F1.register.verify sv app') barriers.push('pre-verify');
      else if(spec.title==='F1.join.mismatch sv app') barriers.push('email-mismatch');
      else if(spec.title==='F3.privacy.other sv app') barriers.push('audit-before','audit-after');
    }
    for(const child of suite.suites??[]) visit(child);
  }
  for(const suite of report.suites) visit(suite);
  if(titles.size||report.errors?.length) throw Error('Thiếu ca trong lane');
  if(barriers.length!==(lane==='main'?4:0)) throw Error('Sai mốc đọc trong lane');
  return barriers;
}

function read(dir,name){
  const file=join(dir,name), s=lstatSync(file,{throwIfNoEntry:false});
  if(!s) return;
  if(!s.isFile()||s.size>1024*1024) throw Error('Tệp archive không phải file thường hoặc quá lớn');
  return readFileSync(file,'utf8');
}

export function archive(profile,input,output,width,lane,execution){
  if(!['pdf','no-pdf'].includes(profile)||![input,output].every(x=>typeof x==='string'&&isAbsolute(x))) throw Error('Profile/path không hợp lệ');
  const pending=profile==='no-pdf'?expected(lane,Number(width)):null;
  if(pending&&!['success','failure','cancelled','skipped'].includes(execution)) throw Error('Thiếu trạng thái job');
  const stat=lstatSync(input,{throwIfNoEntry:false});
  if(stat&&!stat.isDirectory()) throw Error('Evidence không phải thư mục thường');
  const raw=read(input,'run.json');
  const run=JSON.parse(raw??'null');
  const runShape={profile:x=>x===profile,width:is.width,target:is.sha,rollback:is.sha,pair:is.pair,imageLock:is.hash,overlay:is.sha,fixture:is.hash,run:is.count,attempt:is.count};
  if(pending) Object.assign(runShape,{sourceStamp:is.pair,imageIds:x=>allow(x,Object.fromEntries(
    ['postgres','redis','mailpit','minio','fe','caddy','gateway','worker','browser'].map(name=>[name,is.pair])))});
  if((raw!==undefined||!pending||execution==='success')&&
     (!allow(run,runShape)||
     !run.run||!run.attempt||run.target===run.rollback||(pending&&run.width!==Number(width)))) throw Error('Metadata run chưa khóa');
  const files=new Map();
  if(run) files.set('run.json',fmt(run));
  const flows=read(input,`${profile}-flows.jsonl`);
  if(flows&&!run) throw Error('Reporter không có metadata');
  const seen=new Set(), lines=[]; let summary,notRun=0,failed=0;
  for(const line of flows?.trim()?flows.trim().split('\n'):[]){
    const item=JSON.parse(line);
    if(summary) throw Error('Record sau kết quả cuối');
    if(allow(item,{result,globalErrors:is.count,missing:is.count})){summary=item;continue;}
    if(!allow(item,{case:x=>typeof x==='string'&&cases.test(x),role:x=>typeof x==='string'&&roles.test(x),width:x=>x===run.width,
      boundary:x=>x==='app'||x==='ui-only',status,ms:is.count})||item.status==='PASS'&&item.boundary!=='app'||item.status==='UI_ONLY'&&item.boundary!=='ui-only') throw Error('Record ô ngoài allowlist');
    const key=`${item.case}/${item.role}/${item.width}`;
    if(seen.has(key)||(pending&&pending.get(key)?.boundary!==item.boundary)) throw Error('Ô trùng hoặc ngoài khóa');
    seen.add(key);
    pending?.delete(key);
    if(item.status==='NOT_RUN') notRun++;
    if(item.status==='FAIL') failed++;
    lines.push(fmt(item));
  }
  if(pending){
    const incomplete=!summary||pending.size>0;
    if(execution==='success'&&(incomplete||summary.result!=='passed'||summary.globalErrors||summary.missing||notRun||failed)) throw Error('Job thành công nhưng thiếu bằng chứng');
    for(const cell of pending.values()) lines.push(fmt({...cell,status:'NOT_RUN',ms:0}));
    const stage=!run?'before-app':!seen.size?'before-playwright':incomplete?'interrupted':execution!=='success'?'job-failed':'complete';
    files.set('stage.json',fmt({profile,lane,width:Number(width),stage}));
    lines.push(fmt({result:execution==='success'?'passed':'failed',
      globalErrors:summary?.globalErrors??0,missing:pending.size+notRun}));
    files.set('flows.jsonl',lines.join(''));
  }else{
    if(!summary||!seen.size) throw Error('Thiếu JSONL hoặc kết quả cuối; không công bố archive đạt');
    files.set('flows.jsonl',flows);
  }
  if(profile==='pdf'){
    const vie=read(input,'pdf-vie-sha256.txt')?.trim();
    if(vie!=='79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1') throw Error('Thiếu đúng checksum vie');
    files.set('pdf-vie-sha256.txt',vie+'\n');
    for(const kind of ['lecture','paper']){
      const name=`pdf-${kind}.json`, data=JSON.parse(read(input,name)??'null');
      if(!allow(data,{kind:x=>x===kind,sha256:is.hash,markerFound:x=>x===true,textLength:x=>is.count(x)&&x>=50,wallMs:is.count})) throw Error('Thiếu bằng chứng Docling convert');
      files.set(name,fmt(data));
    }
  }
  mkdirSync(output,{mode:0o700});
  const sums=[];
  for(const [name,data] of files){
    writeFileSync(join(output,name),data,{flag:'wx',mode:0o600});
    sums.push(`${createHash('sha256').update(data).digest('hex')}  ${name}`);
  }
  writeFileSync(join(output,'SHA256SUMS'),sums.join('\n')+'\n',{flag:'wx',mode:0o600});
}

if(process.argv[1]?.endsWith('/archive-evidence.mjs')){
  try{
    const args=process.argv.slice(2);
    if(args[0]==='plan') console.log(JSON.stringify(validatePlan(JSON.parse(readFileSync(0,'utf8')),args[1],Number(args[2]))));
    else archive(...args);
  }
  catch{process.stderr.write('QC_EVIDENCE_REJECTED\n');process.exitCode=65;}
}

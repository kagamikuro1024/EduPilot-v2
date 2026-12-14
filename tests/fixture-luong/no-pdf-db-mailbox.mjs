import { closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

const [mode, run, width] = process.argv.slice(2);
const nonceOK = value => typeof value==='string' && /^[0-9a-f]{32}$/.test(value);
function need(ok) { if(!ok) throw Error('QC_DB_MAILBOX_REJECTED'); }
function read(path) {
  try {
    const fd=openSync(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
    try {
      const st=fstatSync(fd);
      need(st.isFile() && st.uid===process.getuid() && st.size>0 && st.size<=1024);
      const bytes=Buffer.alloc(st.size+1);
      need(readSync(fd,bytes)===st.size);
      return JSON.parse(bytes.toString('utf8',0,st.size));
    } finally { closeSync(fd); }
  } catch(error) { if(error.code!=='ENOENT') throw error; }
}

try {
  need(/^[a-z0-9]{8,16}$/.test(run) && ['375','1440'].includes(width));
  const dir=`/tmp/qc-no-pdf-db-${run}-${width}`;
  mkdirSync(dir,{mode:0o700,recursive:true});
  const st=lstatSync(dir);
  need(st.isDirectory() && st.uid===process.getuid() && (st.mode&0o777)===0o700);
  const slot=`${dir}/request`;
  if(mode==='request'){
    const [caseId,op,nonce,uid]=process.argv.slice(5);
    need(nonceOK(nonce));
    const path=`${dir}/request-${nonce}`;
    writeFileSync(path,JSON.stringify({run,width,caseId,op,nonce,...(uid?{uid}:{})}),{flag:'wx',mode:0o600});
    // Single Playwright worker. A fresh request is published only after writing it.
    try { linkSync(path,slot); } finally { unlinkSync(path); }
    const answer=`${dir}/reply-${nonce}`;
    const end=performance.now()+7500;
    while(performance.now()<end){
      const reply=read(answer);
      if(reply){
        unlinkSync(answer);
        need(reply.nonce===nonce && typeof reply.value==='string' && /^(?:[0-9]{1,12}|[A-Z_]{1,32}\|[A-Z_]{1,32})?$/.test(reply.value));
        process.stdout.write(reply.value);
        process.exit(0);
      }
      await sleep(40);
    }
    need(false);
  }else if(mode==='bridge'){
    let pending, closed=false;
    const channel=createInterface({input:process.stdin,crlfDelay:Infinity});
    channel.on('close',()=>{closed=true;});
    channel.on('line',line=>{
      try{
        need(line.length<=256);
        const ack=JSON.parse(line);
        need(pending && nonceOK(ack.nonce) && ack.nonce===pending && typeof ack.value==='string');
        const path=`${dir}/staged-${pending}`;
        writeFileSync(path,line,{flag:'wx',mode:0o600});
        renameSync(path,`${dir}/reply-${pending}`);
        pending=undefined;
      }catch{process.exit(65);}
    });
    while(!closed){
      if(!pending){
        const request=read(slot);
        if(request){
          need(nonceOK(request.nonce));
          unlinkSync(slot);
          pending=request.nonce;
          process.stdout.write(`${JSON.stringify(request)}\n`);
        }
      }
      await sleep(40);
    }
  }else need(false);
}catch { process.stderr.write('QC_DB_MAILBOX_REJECTED\n'); process.exitCode=65; }

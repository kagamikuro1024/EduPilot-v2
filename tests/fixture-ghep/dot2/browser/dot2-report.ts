import type { Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

const cells = [
  ['D2-ATT-60 GV:', 'ATT-60', 'gateway'], ['D2-ATT vòng:', 'ATT-window','gateway-ack-hold'],
  ['D2-ATT offline:', 'ATT-offline','gateway-network-offline'], ['D2-ATT 409:', 'ATT-409','gateway-held-request'],
  ['D2-SET version:', 'SET-version','gateway-ack-hold'], ['D2-SET biên:', 'SET-edge','gateway-transport-fault'],
  ['D2-DUE UTC→VN:', 'DUE-VN','gateway'], ['D2-DUE đồng hồ', 'DUE-clock','browser-clock-real-GET'],
] as const;
export default class Dot2Report implements Reporter {
  printsToStdio(){return true;}
  onBegin(_config:unknown,suite:Suite){ if(suite.allTests().length!==1) throw new Error('QC_DOT2_CELL_COUNT'); }
  onTestEnd(test:TestCase,result:TestResult){
    const row=cells.find(([prefix])=>test.title.startsWith(prefix)), width=Number(test.parent.project()?.name);
    if(!row||![375,1440].includes(width)) { console.log('QC_DOT2_UNKNOWN_CASE'); return; }
    const [,cell,boundary]=row;
    const infra=cell==='ATT-window'&&test.annotations.some(a=>a.type==='dot2-infra'&&a.description==='att-window-flags');
    const status=infra?'INFRA':result.status==='skipped'?'NOT_RUN':result.status!=='passed'?'FAIL':cell==='DUE-clock'?'UI_ONLY':'PASS';
    const flags=cell==='ATT-window'?(test.annotations.some(a=>a.type==='dot2-window-flags'&&a.description==='on')?'gateway=true;course=true':null):undefined;
    const visibility=cell==='DUE-clock'?(test.annotations.some(a=>a.type==='dot2-visibility'&&a.description==='observed')?'OBSERVED':'NOT_RUN'):undefined;
    const timer=test.annotations.find(a=>a.type==='dot2-att-ms')?.description;
    const attMs=cell==='ATT-60'&&timer&&/^\d{1,8}$/.test(timer)?Number(timer):undefined;
    console.log(JSON.stringify({cell,width,boundary,status,flags,visibility,attMs,ms:result.duration}));
  }
  onError(){ console.log('QC_DOT2_ERROR'); }
}

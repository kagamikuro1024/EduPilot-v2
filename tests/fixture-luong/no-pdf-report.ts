import type { FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import cases from './no-pdf-cases.json';

export default class NoPdfReport implements Reporter {
  private planned=new Map<string,{case:string;role:string;width:number;boundary:string}>();
  private errors=0;
  printsToStdio(){return true;}
  onBegin(_config:unknown,suite:Suite){
    const lane=process.env.QC_F1_EXPIRY==='1'?'expiry':'main';
    const expected=new Set(cases[lane]);
    for(const test of suite.allTests()){
      const parts=/^(F(?:1|3|4|14)\.[a-z0-9_.-]+) (sv|gv|ta|admin|ngoai) (app|ui-only)$/.exec(test.title);
      const width=Number(test.parent.project()?.name);
      if(!parts||!expected.delete(test.title)||(width!==375&&width!==1440)){this.errors++;continue;}
      this.planned.set(test.id,{case:parts[1],role:parts[2],width,boundary:parts[3]});
    }
    this.errors+=expected.size;
    if(this.errors) throw new Error('QC_NO_PDF_CASE_PLAN_MISMATCH');
  }
  onError(){this.errors++;}
  onTestEnd(test:TestCase,result:TestResult){
    const item=this.planned.get(test.id);
    if(!item)return;
    this.planned.delete(test.id);
    const status=result.status==='skipped'||result.status==='interrupted'?'NOT_RUN':result.status!=='passed'?'FAIL':item.boundary==='app'?'PASS':'UI_ONLY';
    if(status==='NOT_RUN') this.errors++;
    console.log(JSON.stringify({...item,status,ms:result.duration}));
  }
  async onEnd(result:FullResult){
    for(const item of this.planned.values()) console.log(JSON.stringify({...item,status:'NOT_RUN',ms:0}));
    const missing=this.planned.size;
    const status=this.errors||missing?'failed':result.status;
    console.log(JSON.stringify({result:status,globalErrors:this.errors,missing}));
    return {status};
  }
}

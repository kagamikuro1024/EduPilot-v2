import type { Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

export default class ASG1Report implements Reporter {
  printsToStdio() { return true; }
  onBegin(_config:unknown, suite:Suite) {
    if (suite.allTests().length !== 1) throw new Error('ASG1_CASE_COUNT');
  }
  onTestEnd(test:TestCase,result:TestResult) {
    const width=Number(test.parent.project()?.name);
    if (width!==375 && width!==1440) throw new Error('ASG1_WIDTH');
    console.log(JSON.stringify({case:'ASG-1',width,status:result.status==='passed'?'PASS':result.status==='skipped'?'NOT_RUN':'FAIL'}));
  }
  onError() { console.log('ASG1_RUNNER_ERROR'); }
}

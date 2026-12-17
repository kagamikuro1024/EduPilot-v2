import type { Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

const phases=/^(ORACLE|CONTEXT|LOGIN|MEMBERSHIP|SETTINGS|NOTICE_ACK|NOTICE_FINISH|NOTICE_FAILED|NOTICE_CLOSE|TOPBAR|(ARCHIVED|ACTIVE)_(NAV|GET|UI|ROWS|NAVBAR|REFRESH)|MORE_ACTION|MORE_GET|CLOCK_(INSTALL|PAUSE|DUE|AFTER|EXPIRED)|CLOSE)$/;

function failure(test:TestCase,result:TestResult) {
  const error=result.errors[0], message=error?.message??'';
  const phase=test.annotations.filter(a=>a.type==='asg1-stage').at(-1)?.description??'';
  const kind=result.status==='timedOut'?'TEST_TIMEOUT':
    /No resource with given identifier|No data found for resource/.test(message)?'BODY_UNAVAILABLE':
    /strict mode violation/.test(message)?'STRICT':
    /Timeout|Timed out/.test(message)?'WAIT_TIMEOUT':
    /expect\(|Expected:/.test(message)?'ASSERT':
    /net::|ECONN|request failed/.test(message)?'NETWORK':'OTHER';
  const frame=error?.stack?.match(/^\s+at .*\/(asg1\.spec|asg1-oracle|rig)\.ts:([1-9]\d{0,2}):\d+\)?$/m);
  const step=result.steps.slice().reverse().find(s=>s.location && /\/(asg1\.spec|asg1-oracle|rig)\.ts$/.test(s.location.file) && s.error);
  const source=step?.location??error?.location;
  const name=source?.file.match(/\/(asg1\.spec|asg1-oracle|rig)\.ts$/)?.[1];
  const where=frame?`${frame[1]}.ts:${frame[2]}`:
    name && source && Number.isInteger(source.line) && source.line>0 && source.line<1000?`${name}.ts:${source.line}`:'UNKNOWN:0';
  return {phase:phases.test(phase)?phase:'UNKNOWN',kind,where};
}

export default class ASG1Report implements Reporter {
  printsToStdio() { return true; }
  onBegin(_config:unknown, suite:Suite) {
    if (suite.allTests().length !== 1) throw new Error('ASG1_CASE_COUNT');
  }
  onTestEnd(test:TestCase,result:TestResult) {
    const width=Number(test.parent.project()?.name);
    if (width!==375 && width!==1440) throw new Error('ASG1_WIDTH');
    const status=result.status==='passed'?'PASS':result.status==='skipped'?'NOT_RUN':'FAIL';
    console.log(JSON.stringify({case:'ASG-1',width,status,diagnostic:status==='FAIL'?failure(test,result):undefined}));
  }
  onError() { console.log('ASG1_RUNNER_ERROR'); }
}

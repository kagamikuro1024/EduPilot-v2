import { defineConfig } from '@playwright/test';
import { rig } from './rig';

const width=process.env.QC_NO_PDF_WIDTH;
if ((width !== '1440' && width !== '375') || ['QC_DOT2', 'QC_DOT2_CASE', 'QC_DOT2_APPROVED', 'QC_FAKE_HTTP', 'DOCLING_URL', 'QC_PG','QC_PG_DB','QC_REDIS','PGHOST','PGUSER','PGPASSWORD','PGPASSFILE','DATABASE_URL','REDIS_URL'].some(key=>Object.hasOwn(process.env,key)))
  throw new Error('ASG1_BROWSER_SCOPE');
export default defineConfig({
  testDir:'.', testMatch:'asg1.spec.ts', timeout:100_000, expect:{timeout:10_000}, workers:1, retries:0,
  outputDir:`/tmp/asg1-${rig.run}`, reporter:[['./asg1-report.ts']],
  projects:[{name:width,use:{viewport:{width:Number(width),height:width==='375'?812:900},hasTouch:width==='375'}}],
  use:{baseURL:rig.base,ignoreHTTPSErrors:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',serviceWorkers:'block',trace:'off',screenshot:'off',video:'off'},
});

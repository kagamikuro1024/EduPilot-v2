import { defineConfig } from '@playwright/test';
import { rig } from './rig';

if (process.env.QC_FAKE_HTTP || process.env.DOCLING_URL) throw new Error('Tuyến PDF không thuộc job này');
export default defineConfig({
  testDir: '.', testMatch: ['no-pdf-f1.spec.ts','no-pdf-f14.spec.ts','no-pdf-chat-threads.spec.ts'], timeout: 120_000,
  expect: {timeout:12_000}, workers:1, retries:0,
  reporter:[['./no-pdf-report.ts']], outputDir:`/tmp/no-pdf-${rig.run}`,
  use:{baseURL:rig.base,ignoreHTTPSErrors:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',
    trace:'off',screenshot:'off',video:'off',serviceWorkers:'block'},
  projects:[
    {name:'1440',use:{viewport:{width:1440,height:900}}},
    {name:'375',use:{viewport:{width:375,height:812},hasTouch:true}},
  ],
});

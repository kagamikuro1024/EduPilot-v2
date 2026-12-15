import { defineConfig } from '@playwright/test';
import { rig } from './rig';

if (process.env.QC_FAKE_HTTP || process.env.DOCLING_URL || process.env.QC_PG || process.env.QC_PG_DB || process.env.QC_REDIS)
  throw new Error('Đợt 2 browser không nhận PDF hoặc quyền DB/Redis');
const selected=process.env.QC_DOT2_CASE;
const width=process.env.QC_NO_PDF_WIDTH;
if(width!=='1440'&&width!=='375') throw new Error('Một ô Đợt 2 cần đúng cỡ viewport');
if(process.env.QC_DOT2_APPROVED==='isolated-dot2-gateway' && !selected) throw new Error('Một DB mới cho đúng một ca Đợt 2');
export default defineConfig({
  testDir:'.',testMatch:'dot2.spec.ts',
  ...(selected?{grep:new RegExp(' '+selected.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}:{}),
  timeout:100_000,expect:{timeout:10_000},workers:1,retries:0,
  outputDir:`/tmp/dot2-${rig.run}`,reporter:[['./dot2-report.ts']],
  projects:[{name:width,use:{viewport:{width:Number(width),height:width==='375'?812:900},hasTouch:width==='375'}}],
  use:{baseURL:rig.base,ignoreHTTPSErrors:true,trace:'off',screenshot:'off',video:'off',serviceWorkers:'block',locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh'},
});

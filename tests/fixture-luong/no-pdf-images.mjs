import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { image, manifest } from './guard-pdf.mjs';

const upstream = ['postgres','redis','mailpit','minio','fe','caddy'];
const derivatives = ['gateway','worker','browser'];
const baseRevisions={gateway:'28d8b5d5aec708668002d114253e6cb75a09eb4a',worker:'5da4f50ac997a00e9b71bfd609305b38ec200186'};
const hex = /^[a-f0-9]{64}$/;
const id = /^sha256:[a-f0-9]{64}$/;
const git = /^[a-f0-9]{40}$/;
const digestRef = /^[a-z0-9][a-z0-9._:/-]+@sha256:[a-f0-9]{64}$/;
const keys = (obj,want)=>JSON.stringify(Object.keys(obj??{}).sort())===JSON.stringify([...want].sort());
const hash = raw=>'sha256:'+createHash('sha256').update(raw).digest('hex');
function need(ok){if(!ok) throw Error('QC_NO_PDF_IMAGE_STAMP_REJECTED');}

export function sourceStamp(raw,pins){
  const s=JSON.parse(raw);
  need(keys(s,['goose','feApp','upstream','derivatives','baseImages',...(s.disk===undefined?[]:['disk'])]) && keys(s.upstream,upstream) && keys(s.derivatives,derivatives));
  for(const [name,v] of Object.entries(s.upstream)){
    need(keys(v,['ref','amd64Manifest','imageId']) && digestRef.test(v.ref) && v.ref.endsWith('@'+v.amd64Manifest) && id.test(v.imageId));
  }
  const sourceInputs={};
  for(const [name,v] of Object.entries(s.derivatives)){
    need(keys(v,['revision','contextSha256','dockerfileSha256','bases']) && v.revision===(baseRevisions[name]??pins.target_sha) && hex.test(v.contextSha256) && hex.test(v.dockerfileSha256));
    need(Array.isArray(v.bases) && v.bases.length>0 && v.bases.every(r=>digestRef.test(r)) && new Set(v.bases).size===v.bases.length);
  }
  const bases=new Set(Object.values(s.derivatives).flatMap(v=>v.bases));
  need(bases.size===3 && keys(s.baseImages,[...bases]) && Object.values(s.baseImages).every(v=>id.test(v)));
  for(const [name,v] of Object.entries(s.derivatives)){
    sourceInputs[name]=hash(JSON.stringify([name,v.revision,v.contextSha256,v.dockerfileSha256,v.bases.map(ref=>[ref,s.baseImages[ref]])]));
  }
  const d=s.disk;
  if(d!==undefined) need(keys(d,['runnerTempPeakGiB','dockerPeakGiB','containerdPeakGiB','measurementSha256']) &&
    hex.test(d.measurementSha256) && ['runnerTemp','docker','containerd'].every(k=>Number.isSafeInteger(d[k+'PeakGiB'])&&d[k+'PeakGiB']>0&&d[k+'PeakGiB']<=120));
  const measureR3=process.env.GITHUB_REF==='refs/tags/qc-no-pdf-measure-fe-11.5-r3' &&
    process.env.QC_R3_MEASURE_APPROVAL==='no-pdf-fe-r3-measure-approved';
  need(pins.tag===`qc-fe-app-ro-11.5-build-${measureR3?'r3':'r2'}` && pins.repository==='kagamikuro1024/EduPilot-v2' &&
    s.feApp.revision===pins.target_sha && s.feApp.pairSha256===pins.pair_sha256 && (!measureR3 || d===undefined));
  // Public gateway database baseline #146, independent of the FE target SHA.
  need(s.goose===32 && keys(s.feApp,['revision','pairSha256','appSha256','treeSha256','buildId']) && git.test(s.feApp.revision) &&
    [s.feApp.pairSha256,s.feApp.appSha256,s.feApp.treeSha256].every(v=>id.test(v)) && /^[A-Za-z0-9_-]{1,127}$/.test(s.feApp.buildId));
  return {...s,sourceInputs,sourceStampSha256:hash(raw)};
}

export function observedImage(s,name,local){
  const v=s.derivatives[name];
  need(local && id.test(local.Id));
  const lock=v?{ref:local.Id,imageId:local.Id,revision:v.revision,inputs:s.sourceInputs[name]}:s.upstream[name];
  image({images:{[name]:lock}},name,local);
  if(v) need(local.Config?.Labels?.['org.opencontainers.image.source-inputs']===lock.inputs);
  return lock;
}

export function observedBase(s,ref,local){
  const imageId=s.baseImages[ref];
  need(imageId);
  const lock={ref,amd64Manifest:ref.split('@')[1],imageId};
  image({images:{base:lock}},'base',local);
}
export function runtimeLock(s,observations){
  need(keys(observations,[...upstream,...derivatives]));
  const images=Object.fromEntries(Object.entries(observations).map(([name,local])=>[name,observedImage(s,name,local)]));
  return manifest({images,goose:s.goose,feApp:s.feApp,sourceStampSha256:s.sourceStampSha256},'no-pdf');
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const [op,stamp,pinfile,dir]=process.argv.slice(2);
    const s=sourceStamp(readFileSync(stamp),JSON.parse(readFileSync(pinfile)));
    if(op==='source') console.log(JSON.stringify(s));
    else if(op==='runtime'||op==='upstream'){
      const observations=Object.fromEntries((op==='runtime'?[...upstream,...derivatives]:upstream).map(name=>{
        const docs=JSON.parse(readFileSync(`${dir}/${name}.json`));
        need(Array.isArray(docs)&&docs.length===1); return [name,docs[0]];
      }));
      if(op==='runtime') console.log(JSON.stringify(runtimeLock(s,observations)));
      else {
        for(const name of upstream) observedImage(s,name,observations[name]);
        Object.keys(s.baseImages).sort().forEach((ref,i)=>{
          const docs=JSON.parse(readFileSync(`${dir}/base-${i}.json`));
          need(Array.isArray(docs)&&docs.length===1);
          observedBase(s,ref,docs[0]);
        });
      }
    }else need(false);
  }catch{process.stderr.write('QC_NO_PDF_IMAGE_STAMP_REJECTED\n');process.exitCode=65;}
}

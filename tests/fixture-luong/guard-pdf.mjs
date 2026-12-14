import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const id = /^sha256:[a-f0-9]{64}$/;
const sha = /^[a-f0-9]{40}$/;
const digest = /^([a-z0-9][a-z0-9._:/-]+)@(sha256:[a-f0-9]{64})$/;
const taskImages = ['gateway', 'worker', 'browser', 'docling'];
const feChild='sha256:f20c179292581ef2924be1cd1ccbde34a37d485fe5fa4abeca0cb703c3b20b53';
const feConfig='sha256:6d148c640b1e614c0f92fe98d9177a790d0caeaa0536de03b86873249fe1eb55';
const stage = {
  stores: ['postgres', 'redis', 'mailpit', 'minio'],
  extract: ['postgres', 'redis', 'mailpit', 'minio', 'docling', 'fake-pdf'],
  app: ['postgres', 'redis', 'mailpit', 'minio', 'docling', 'fake-pdf', 'gateway', 'worker', 'fe', 'caddy'],
};
function stageServices(name, profile) {
  need(profile==='pdf'||profile==='no-pdf','invalid_profile');
  if(profile==='no-pdf') need(name!=='extract','extract_in_no_pdf');
  const services=name==='browser'?[...stage.app,'browser']:stage[name];
  need(services,'invalid_stage');
  return profile==='pdf'?services:services.filter(s=>s!=='docling'&&s!=='fake-pdf');
}
const VIE='79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1';
const base='ghcr.io/docling-project/docling-serve-cpu:v1.36.0@sha256:225c8586e20d5d0fc6811a9e0e044fa602bcc4393f00389009bad42d6787b58f';
const equal = (a,b) => {
  if(a.length!==b.length) return false;
  const ordered=[...b].sort();
  return [...a].sort().every((v,i)=>v===ordered[i]);
};
function need(ok, issue) { if (!ok) throw new Error(issue); }
function keys(obj) { return Object.keys(obj ?? {}); }
function proxy(names) { return names.some(k=>/^(?:http|https|all)_proxy(?:=|$)/i.test(k)); }
function dbEnv(names) { return names.some(k=>/^(?:QC_(?:PG(?:_DB)?|REDIS|(?:DB|APP|READ)_PASS)|PG[A-Z_]+|DATABASE_URL|REDIS_URL)(?:=|$)/.test(k)); }
function mounts(fixture,out,feApp,profile,browserFixture) {
  return {
    fe: [[feApp,'/app',false]],
    caddy: [[resolve(fixture,'Caddyfile.pdf'),'/etc/caddy/Caddyfile',false]],
    'fake-pdf': ['fake-pdf.mjs','fixture-pdf.mjs','convert-preflight.mjs'].map(n=>[resolve(fixture,n),`/fixture/${n}`,false]),
    gateway: [[resolve(fixture,'chat-replay.json'),'/fixture/chat-replay.json',false]],
    worker: [[resolve(fixture,'chat-replay.json'),'/fixture/chat-replay.json',false]],
    browser: [[profile==='pdf'?fixture:browserFixture,'/app/frontend/fixture-luong',false],...(profile==='pdf'?[[out,'/out',true]]:[])],
  };
}
const authorizedTmpfs = { postgres:'/var/lib/postgresql', redis:'/data', minio:'/data' };
const authorizedImageVolumes = { caddy:['/data','/config'], postgres:['/var/lib/postgresql','/var/lib/postgresql/data'], redis:['/data'], minio:['/data'] };
export function manifest(m, profile='pdf') {
  need(Number.isSafeInteger(m.goose) && (profile==='no-pdf'?m.goose===32:m.goose>=20) && equal(keys(m.images),stageServices('browser',profile)), 'manifest_shape');
  const fe=m.images.fe, app=m.feApp;
  need(fe.ref===`node@${feChild}` && fe.amd64Manifest===feChild && fe.imageId===feConfig, 'fe_node_identity');
  need(app && sha.test(app.revision) && id.test(app.pairSha256) && id.test(app.appSha256) &&
    id.test(app.treeSha256) && /^[a-zA-Z0-9_-]{1,127}$/.test(app.buildId), 'fe_app_identity');
  for(const [s,i] of Object.entries(m.images)) {
    need(id.test(i.imageId), `image_id_${s}`);
    if (taskImages.includes(s)) {
      need(i.ref===i.imageId && sha.test(i.revision) && /^sha256:[a-f0-9]{64}$/.test(i.inputs), `build_identity_${s}`);
      if(s==='docling') need(i.base===base && id.test(i.amd64Manifest) && i.vie===VIE, 'docling_inputs');
    } else need(digest.test(i.ref) && id.test(i.amd64Manifest), `upstream_image_${s}`);
  }
  return m;
}
export function image(m, s, local) {
  const lock=m.images[s];
  need(lock && local.Id===lock.imageId && local.Os==='linux' && local.Architecture==='amd64', `local_image_${s}`);
  if(taskImages.includes(s)) {
    need(local.Config?.Labels?.['org.opencontainers.image.revision']===lock.revision, `local_revision_${s}`);
  } else {
    const repo=digest.exec(lock.ref)[1];
    need((local.RepoDigests??[]).some(v=>v===lock.ref || v===`${repo}@${lock.amd64Manifest}`), `local_repo_digest_${s}`);
  }
}
export async function verifyFeApp(m, root, treeFile) {
  need(root===realpathSync(root), 'fe_app_path');
  const tree=readFileSync(treeFile);
  need(`sha256:${createHash('sha256').update(tree).digest('hex')}`===m.feApp.treeSha256, 'fe_tree_sha');
  const rows=JSON.parse(tree);
  const known=new Map(rows.map(x=>[x.path,x]));
  const paths=['.'];
  const stat=new Map();
  for (const path of paths) {
    const row=known.get(path);
    need(row,'fe_unexpected_path');
    const local=resolve(root,path), s=lstatSync(local);
    need((s.mode&0o777)===row.mode,'fe_file_mode');
    stat.set(path,s);
    if (row.kind==='dir') {
      need(s.isDirectory(),'fe_directory');
      for (const child of readdirSync(local)) paths.push(path==='.'?child:`${path}/${child}`);
    } else if (row.kind==='symlink') {
      need(s.isSymbolicLink() && readlinkSync(local)===row.link,'fe_symlink');
    } else {
      need(s.isFile(),'fe_file');
      if(row.kind==='file'){
        need(s.size===row.bytes,'fe_file_size');
        const hash=createHash('sha256');
        for await(const part of createReadStream(local)) hash.update(part);
        need(`sha256:${hash.digest('hex')}`===row.sha256,'fe_file_sha');
      } else need(row.kind==='hardlink','fe_file_kind');
    }
  }
  need(paths.length===known.size && rows.length===known.size,'fe_tree_count');
  for(const row of rows) if(row.kind==='hardlink'){
    const a=stat.get(row.path), b=stat.get(row.link);
    need(b && a.ino===b.ino && a.dev===b.dev,'fe_hardlink');
  }
  need(readFileSync(resolve(root,'frontend/.next/BUILD_ID'),'utf8').trim()===m.feApp.buildId,'fe_build_id');
}

export function config(m, c, project, fixture, out, pdfMode, feApp, profile='pdf', browserFixture) {
  need(c.name===project && equal(keys(c.networks),['default']) && c.networks.default.internal===true && c.networks.default.name===`${project}_default` && !c.networks.default.external && !c.networks.default.driver_opts, 'compose_network');
  need(equal(keys(c.services),keys(m.images)) && keys(c.volumes).length===0 && keys(c.secrets).length===0 && keys(c.configs).length===0, 'compose_resources');
  const permitted=mounts(fixture,out,feApp,profile,browserFixture);
  for (const [s,v] of Object.entries(c.services)) {
    need(v.image===m.images[s].ref && !v.build && !v.privileged && !v.use_api_socket && !v.ports?.length && !v.devices?.length && !v.cap_add?.length && !v.extra_hosts?.length && !v.dns?.length && !v.pid && !v.userns_mode && !proxy(keys(v.environment)), `compose_unsafe_${s}`);
    need(s==='browser' ? v.network_mode==='service:caddy' && keys(v.networks).length===0 : !v.network_mode && equal(keys(v.networks),['default']), `compose_service_network_${s}`);
    const bound=(v.volumes??[]).map(x=>{need(x.type==='bind' && !x.bind?.propagation, `compose_bind_${s}`);return JSON.stringify([x.source,x.target,!x.read_only]);});
    need(equal(bound,(permitted[s]??[]).map(x=>JSON.stringify(x))), `compose_mounts_${s}`);
    need(equal(v.tmpfs??[],authorizedTmpfs[s]?[authorizedTmpfs[s]]:[]), `compose_tmpfs_${s}`);
  }
  const {worker,gateway,'fake-pdf':fake,caddy,fe}=c.services;
  need(fe.read_only===true && fe.working_dir==='/app' && fe.user==='1000:1000' &&
    JSON.stringify(fe.command)===JSON.stringify(['node','frontend/server.js']) &&
    equal(keys(fe.environment),['NODE_ENV','NEXT_TELEMETRY_DISABLED','PORT','HOSTNAME']) &&
    fe.environment.NODE_ENV==='production' && fe.environment.HOSTNAME==='0.0.0.0' &&
    String(fe.environment.PORT)==='3000' && String(fe.environment.NEXT_TELEMETRY_DISABLED)==='1', 'fe_command');
  if(profile==='pdf'){
    need(['happy','faults'].includes(pdfMode) && fake.environment.QC_PDF_MODE===pdfMode && worker.environment.DOCLING_URL===(pdfMode==='happy'?'http://docling:5001':'http://fake-pdf:8080'), 'docling_route');
  }else{
    need(profile==='no-pdf' && !fake && !c.services.docling &&
      ![gateway,worker,c.services.browser].some(s=>keys(s.environment).some(k=>/^(DOCLING_|QC_(PDF_|FAKE_HTTP))/.test(k))), 'pdf_in_no_pdf');
    need(c.services.browser.user==='pwuser', 'browser_user');
    need(!dbEnv(keys(c.services.browser.environment)), 'browser_db_env');
  }
  for(const app of [gateway,worker]) need(app.environment.APP_ENV==='test' && app.environment.LLM_PROVIDER==='fake' && String(app.environment.LLM_DECISION_ALLOW_REAL)==='false' && String(app.environment.JUDGE_CONSUMER)==='false' && app.environment.DATABASE_URL.includes('@postgres:5432/qc_luong_') && app.environment.REDIS_URL==='redis://redis:6379/0' && app.environment.BLOB_ENDPOINT==='minio:9000' && app.environment.BLOB_PUBLIC_ENDPOINT==='localhost' && String(app.environment.BLOB_PUBLIC_USE_SSL)==='true', 'backend_isolation');
  need(caddy.volumes.length===1,'caddy_config');
}
export function runtime(m, network, containers, project, fixture, out, name, feApp, profile='pdf', browserFixture) {
  const want=stageServices(name,profile);
  need(want && network.Name===`${project}_default` && network.Internal===true && network.Driver==='bridge' && network.Labels?.['com.docker.compose.project']===project, 'runtime_network');
  const byName=new Map(containers.map(c=>[c.Config?.Labels?.['com.docker.compose.service'],c]));
  need(equal([...byName.keys()],want) && containers.length===want.length, 'runtime_namespace_members');
  need(equal(keys(network.Containers),containers.filter(c=>c!==byName.get('browser')).map(c=>c.Id)), 'runtime_network_members');
  const permitted=mounts(fixture,out,feApp,profile,browserFixture);
  for(const [s,c] of byName){
    const h=c.HostConfig,n=c.NetworkSettings;
    need(c.Image===m.images[s].imageId && c.Config.Labels['com.docker.compose.project']===project && c.State.Running && c.State.Health?.Status!=='unhealthy',`runtime_image_state_${s}`);
    need(!h.Privileged && !h.PublishAllPorts && keys(h.PortBindings).length===0 && !h.CapAdd?.length && !h.Devices?.length && !h.DeviceRequests?.length && !h.ExtraHosts?.length && !h.Dns?.length && !h.VolumesFrom?.length && h.PidMode!=='host' && h.IpcMode!=='host' && !proxy(c.Config.Env??[]),`runtime_unsafe_${s}`);
    if(profile==='no-pdf') need(!(c.Config.Env??[]).some(k=>/^(DOCLING_|QC_(PDF_|FAKE_HTTP))/.test(k)), 'runtime_pdf_in_no_pdf');
    if(s==='fe') need(h.ReadonlyRootfs===true && c.Config.WorkingDir==='/app' && c.Config.User==='1000:1000' &&
      JSON.stringify(c.Config.Cmd)===JSON.stringify(['node','frontend/server.js']), 'fe_runtime_command');
    if(s==='browser'){
      need(h.NetworkMode===`container:${byName.get('caddy').Id}` && keys(n.Networks).length===0, 'browser_caddy_netns');
    }
    else need(h.NetworkMode===network.Name && equal(keys(n.Networks),[network.Name]) && n.Networks[network.Name].NetworkID===network.Id,`runtime_service_network_${s}`);
    const bound=[];
    for(const v of c.Mounts){
      if(v.Type==='bind') { need(!v.Propagation || v.Propagation==='rprivate',`bind_propagation_${s}`); bound.push(JSON.stringify([v.Source,v.Destination,v.RW])); }
      else if(v.Type==='volume') need((authorizedImageVolumes[s]??[]).includes(v.Destination) && /^[a-f0-9]{64}$/.test(v.Name),`runtime_volume_${s}`);
      else need(v.Type==='tmpfs' && v.Destination===authorizedTmpfs[s],`runtime_mount_${s}`);
    }
    need(equal(bound,(permitted[s]??[]).map(x=>JSON.stringify(x))) && equal(keys(h.Tmpfs),authorizedTmpfs[s]?[authorizedTmpfs[s]]:[]),`runtime_binds_${s}`);
    if(s==='browser' && profile==='no-pdf'){
      need(c.Config.User==='pwuser','browser_user');
      need(!dbEnv(c.Config.Env??[]),'browser_db_env');
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const [op,file,hash,arg]=process.argv.slice(2);
    const raw=readFileSync(file);
    need(/^[a-f0-9]{64}$/.test(hash) && createHash('sha256').update(raw).digest('hex')===hash,'manifest_sha256');
    const e=process.env, project=`qc-luong-${e.QC_RUN_ID}`, profile=e.QC_LUONG_PROFILE||'pdf';
    const m=manifest(JSON.parse(raw),profile);
    if(profile==='no-pdf'){
      const dir=e.QC_BROWSER_FIXTURE_DIR;
      if(op==='config'||op==='runtime'){
        const allowed=['rig.ts','no-pdf-cases.json','no-pdf-case.ts','no-pdf-f1.spec.ts','no-pdf-f14.spec.ts',
          'no-pdf-chat-threads.spec.ts','no-pdf.config.ts','no-pdf-report.ts','no-pdf-db-mailbox.mjs'];
        need(dir===resolve(e.QC_NO_PDF_SCRATCH,'browser-fixture') && dir===realpathSync(dir) &&
          equal(readdirSync(dir),allowed) && allowed.every(name=>lstatSync(resolve(dir,name)).isFile()), 'browser_fixture_allowlist');
      }
      const pins=readFileSync(e.QC_FE_ACCEPT_PINS);
      const checksum=createHash('sha256').update(pins).digest('hex');
      need(checksum===e.QC_FE_ACCEPT_PINS_SHA256,'pins_sha256');
      const tuple=JSON.parse(pins);
      need(tuple.repository==='kagamikuro1024/EduPilot-v2' &&
        tuple.target_sha===m.feApp.revision && tuple.pair_sha256===m.feApp.pairSha256,'pins_pair_identity');
    }
    if (op==='manifest') console.log(`manifest=ok goose=${m.goose}`);
    else if(op==='fe-app') {
      await verifyFeApp(m,e.QC_FE_APP_DIR,e.QC_FE_TREE);
      console.log('fe-app=ok');
    } else {
      const data=JSON.parse(readFileSync(0,'utf8'));
      if(op==='image'){ need(data.length===1,'local_image_count'); image(m,arg,data[0]); }
      else if(op==='config') config(m,data,project,e.QC_FIXTURE_DIR,e.QC_EVIDENCE,e.QC_PDF_MODE,e.QC_FE_APP_DIR,profile,e.QC_BROWSER_FIXTURE_DIR);
      else if(op==='runtime') runtime(m,data[0],data.slice(1),project,e.QC_FIXTURE_DIR,e.QC_EVIDENCE,arg,e.QC_FE_APP_DIR,profile,e.QC_BROWSER_FIXTURE_DIR);
      else need(false,'invalid_guard_operation');
      console.log(`${op}${arg?' '+arg:''}=ok`);
    }
  } catch(e) {
    const msg=/^[a-zA-Z_0-9-]+$/.test(e.message) ? e.message : 'invalid_guard_input';
    console.error(`PDF guard: ${msg}`);
    process.exitCode=65;
  }
}

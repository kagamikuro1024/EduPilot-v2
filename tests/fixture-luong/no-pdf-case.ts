import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { email, id, login, open, type Role, type Width } from './rig';

type RoleLabel = 'sv'|'gv'|'ta'|'admin'|'ngoai';
export type Actor = {page:Page; context:BrowserContext; token:string};
export const btn=(p:Page,name:string)=>p.getByRole('button',{name,exact:true});
export const h1=(p:Page,name:string)=>p.getByRole('heading',{name,level:1,exact:true});
export const course=(w:Width,n=10)=>`/courses/${id(w,n)}`;
export const auth=(token:string)=>({Authorization:`Bearer ${token}`});

export function run(code:string,role:RoleLabel,body:(w:Width,page:()=>Promise<Page>,actor:(role:Role)=>Promise<Actor>)=>Promise<void>,boundary:'app'|'ui-only'='app'){
  test(`${code} ${role} ${boundary}`,async({browser},info)=>{
    const project=info.project.name;
    if(project!=='1440'&&project!=='375') throw new Error('Cỡ ngoài ma trận luồng');
    const width:Width=project==='1440'?1440:375;
    const contexts:BrowserContext[]=[], egress:string[]=[];
    async function page(){const c=await open(browser,width,egress); contexts.push(c); return c.newPage();}
    async function actor(role:Role){const p=await page(); return {page:p,context:p.context(),token:await login(p,email(width,role))};}
    try{await body(width,page,actor);}
    finally{await Promise.all(contexts.map(c=>c.close()));expect(egress).toEqual([]);}
  });
}

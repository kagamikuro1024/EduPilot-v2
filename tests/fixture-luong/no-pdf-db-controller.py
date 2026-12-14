from contextlib import ExitStack
import json
import os
from pathlib import Path
import re
import selectors
import subprocess
import sys

OPS = {
    'pre-verify': ('F1.register.verify sv app', "SELECT count(*) FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'uid'::uuid AND status='ACTIVE'"),
    'email-mismatch': ('F1.join.mismatch sv app', "SELECT status::text||'|'||warning FROM enrollments WHERE course_id=:'course'::uuid AND user_id=:'uid'::uuid"),
    'audit-before': ('F3.privacy.other sv app', "SELECT count(*) FROM llm_audit WHERE course_id=:'course'::uuid AND user_id=:'uid'::uuid"),
    'audit-after': ('F3.privacy.other sv app', "SELECT count(*) FROM llm_audit WHERE course_id=:'course'::uuid AND user_id=:'uid'::uuid"),
}


def need(ok):
    if not ok:
        raise ValueError('QC_DB_BARRIER_REJECTED')


def fixture_id(width, slot):
    return f'20000000-0000-7000-8000-{int(width)*100+slot:012d}'


class Barriers:
    def __init__(self, run, width, plan):
        need(re.fullmatch('[a-z0-9]{8,16}',run) and width in ('375','1440'))
        need(isinstance(plan,list) and len(plan)==4 and set(plan)==set(OPS) and
             plan.index('audit-after')==plan.index('audit-before')+1)
        self.run, self.width, self.plan = run,width,tuple(plan)
        self.nonces = set()

    def step(self, raw, query):
        r = json.loads(raw)
        n = len(self.nonces)
        need(n<len(self.plan) and isinstance(r,dict))
        op = self.plan[n]
        case, sql = OPS[op]
        uid = op in ('pre-verify','email-mismatch')
        need(set(r)=={'run','width','caseId','op','nonce'}|({'uid'} if uid else set()))
        need((r['run'],r['width'],r['caseId'],r['op'])==(self.run,self.width,case,op))
        nonce = r['nonce']
        need(isinstance(nonce,str) and re.fullmatch('[0-9a-f]{32}',nonce) and nonce not in self.nonces)
        user = r['uid'] if uid else fixture_id(self.width,3)
        need(isinstance(user,str) and re.fullmatch('[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',user))
        if uid:
            need(not user.startswith('20000000-0000-7000-8000-'))  # registered account is not the seeded actor
        value = query(sql,fixture_id(self.width,10),user)
        need(isinstance(value,str) and re.fullmatch(
            r'(?:[A-Z_]{1,32}\|[A-Z_]{1,32})?' if op=='email-mismatch' else '[0-9]{1,12}',value))
        self.nonces.add(nonce)
        return json.dumps(dict(nonce=nonce,value=value)).encode()+b'\n'


def stop(proc):
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(3)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def run(width, plan, args):
    env = os.environ
    run_id = env['QC_RUN_ID']
    db = f'qc_luong_{run_id}'
    need(env['QC_PG_DB']==db and env.get('QC_F1_EXPIRY','0')=='0'
         and env.get('QC_LUONG_PROFILE')=='no-pdf' and env.get('QC_NO_PDF_APPROVED')=='isolated-no-pdf-runner'
         and env.get('GITHUB_REF')=='refs/tags/qc-flows-no-pdf-11.5-r1' and env.get('GITHUB_ACTIONS')=='true'
         and not env.get('GH_TOKEN') and not env.get('GITHUB_TOKEN')
         and (Path(env['QC_NO_PDF_SCRATCH'])/'.bound').is_file())
    barriers = Barriers(run_id,width,plan)
    compose = ['docker','compose','--env-file','/dev/null','-p',f'qc-luong-{run_id}',
               '-f',str(Path(__file__).resolve().with_name('compose.luong.yml')),'exec','-T']
    def query(sql,course,user):
        out = subprocess.check_output(compose+['-e','PGPASSWORD','-e','PGOPTIONS','postgres','psql','-XAtqw',
            '-v','ON_ERROR_STOP=1','-h','127.0.0.1','-U','qc_read','-d',db,'-v',f'course={course}','-v',f'uid={user}'],
            env=dict(env, PGPASSWORD=env['QC_READ_PASS'], PGOPTIONS='-c statement_timeout=3000 -c default_transaction_read_only=on'),
            input=(f'BEGIN READ ONLY;\n{sql};\nROLLBACK;\n').encode(),stderr=subprocess.DEVNULL,timeout=5)
        return out.decode('ascii').strip()
    with ExitStack() as stack:
        bridge = subprocess.Popen(compose+['browser','node','fixture-luong/no-pdf-db-mailbox.mjs','bridge',run_id,width],
                                 stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        stack.callback(stop,bridge)
        play = subprocess.Popen(compose+['-e',f'QC_NO_PDF_WIDTH={width}','browser','pnpm','exec','playwright','test',*args],
                               stdin=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        stack.callback(stop,play)
        sel = stack.enter_context(selectors.DefaultSelector())
        sel.register(bridge.stdout,selectors.EVENT_READ)
        data=b''
        while play.poll() is None:
            for _,_ in sel.select(0.2):
                block=os.read(bridge.stdout.fileno(),1024)
                need(block)
                data+=block
                while b'\n' in data:
                    line,_,data=data.partition(b'\n')
                    need(0<len(line)<=1024)
                    bridge.stdin.write(barriers.step(line,query))
                    bridge.stdin.flush()
                need(len(data)<=1024)
        if play.returncode==0:
            need(len(barriers.nonces)==len(barriers.plan) and not data)
        return play.returncode


if __name__=='__main__':
    try:
        width, plan, *args = sys.argv[1:]
        raise SystemExit(run(width,json.loads(plan),args))
    except Exception:
        raise SystemExit('QC_DB_BARRIER_REJECTED') from None

"""Filter ASG-1 outputs. This module does not contact Docker, PostgreSQL or a network."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

PAIR = 'sha256:c95a2aaafb81670f0d0e2aa687026f39b94b3b5b9a4b0a098a506f1c6f096237'
TARGET = '21581de814ebfbd8bb9df28a80d0e6d862f46b6c'
GATEWAY = '28d8b5d5aec708668002d114253e6cb75a09eb4a'
WORKER = '5da4f50ac997a00e9b71bfd609305b38ec200186'
BROWSER = '0665eb7ff9dcaeb28c4f3dab17e7862ef2ead5c4e72868be686d062f687afad7'


def require(ok, code):
    if not ok:
        raise ValueError(code)


def bounded(path, cap):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        before = os.fstat(fd)
        require(stat.S_ISREG(before.st_mode) and os.stat(path, follow_symlinks=False) == before and 0 < before.st_size <= cap, 'file')
        data = f.read(before.st_size + 1)
        after = os.fstat(fd)
        fields = ('st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns')
        require(len(data) == before.st_size and all(getattr(before,k)==getattr(after,k) for k in fields), 'changed')
        return data


def unique(pairs):
    row = dict(pairs)
    require(len(row) == len(pairs), 'duplicate')
    return row


def entry(raw):
    require(raw.endswith(b'\n') and raw.count(b'\n') == 1, 'receipt_lines')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique)


def oracle(path, run, nonce, width):
    raw = bounded(path, 32768)
    obj = entry(raw)
    require(isinstance(obj, dict) and set(obj) == {'schema','run','nonce','width','actor','asOfMs','courses'}
            and obj['schema'] == 'asg1-db-v1' and obj['run'] == run and obj['nonce'] == nonce
            and type(obj['width']) is int and obj['width'] == width, 'oracle_scope')
    ident = lambda n: f'20000000-0000-7000-8000-{width*100+n:012d}'
    require(obj['actor'] == ident(3) and type(obj['asOfMs']) is int and obj['asOfMs'] > 0, 'oracle_actor')
    require(isinstance(obj['courses'], dict) and set(obj['courses']) == {'A','B'}, 'oracle_courses')
    for side,num,status,count in (('A',10,'ACTIVE',52),('B',11,'ARCHIVED',1)):
        c = obj['courses'][side]
        require(isinstance(c, dict) and set(c) == {'id','status','rows'} and c['id'] == ident(num) and c['status'] == status
                and isinstance(c['rows'], list) and len(c['rows']) == count, 'oracle_roster')
    return hashlib.sha256(raw).hexdigest()


def browser(path, width):
    row = entry(bounded(path, 4096))
    require(row == {'case':'ASG-1','width':width,'status':'PASS'} and type(row['width']) is int, 'browser_status')


def diagnostic(path, width):
    row = entry(bounded(path, 4096))
    require(isinstance(row, dict) and row.get('case')=='ASG-1' and row.get('width')==width and row.get('status')=='FAIL', 'input')
    diag = row['diagnostic']
    phase, kind, where = diag['phase'], diag['kind'], diag['where']
    require(re.fullmatch(r'UNKNOWN|ORACLE|CONTEXT|LOGIN|MEMBERSHIP|SETTINGS|NOTICE_ACK|NOTICE_FINISH|NOTICE_FAILED|NOTICE_CLOSE|TOPBAR|'
                         r'(ARCHIVED|ACTIVE)_(NAV|GET|UI|ROWS|NAVBAR|REFRESH)|MORE_ACTION|MORE_GET|'
                         r'CLOCK_(INSTALL|PAUSE|DUE|AFTER|EXPIRED)|CLOSE', phase)
            and kind in ('TEST_TIMEOUT','BODY_UNAVAILABLE','STRICT','WAIT_TIMEOUT','ASSERT','NETWORK','OTHER')
            and re.fullmatch(r'UNKNOWN:0|(asg1\.spec|asg1-oracle|rig)\.ts:[1-9][0-9]{0,2}', where), 'input')
    print(f'ASG1_DIAG phase={phase} kind={kind} at={where}')


def seal(folder, width, run, nonce, run_id, job, overlay, overlay_lock):
    root = Path(folder)
    checks = bounded(root/'checks.json', 4096)
    check = entry(checks)
    require(isinstance(check,dict) and set(check) == {'run','nonce','width','pg','redis','browser','oracle','audit','lan','cleanup','browser_rc'}, 'checks_shape')
    require(check['run']==run and check['nonce']==nonce and type(check['width']) is int and check['width']==width, 'checks_scope')
    ids = [check[k] for k in ('pg','redis','browser')]
    require(len(set(ids)) == 3 and all(re.fullmatch('[0-9a-f]{64}',x) for x in ids)
            and re.fullmatch('[0-9a-f]{64}',check['oracle']), 'checks_id')
    require(check['audit']=='UNCHANGED' and check['lan']=='MARKER_AND_RETAKE' and check['cleanup']=='EMPTY'
            and type(check['browser_rc']) is int and check['browser_rc']==0, 'checks_failed')
    require(re.fullmatch('[0-9a-f]{12}',run) and re.fullmatch('[0-9a-f]{32}',nonce) and width in (375,1440)
            and re.fullmatch('[1-9][0-9]+',run_id) and run_id != job
            and re.fullmatch('[1-9][0-9]+',job) and re.fullmatch('[0-9a-f]{40}',overlay)
            and re.fullmatch('[0-9a-f]{64}',overlay_lock), 'seal_pin')
    expected = '\n'.join([run,nonce,str(width),run_id,job,*ids,check['oracle']])+'\n'
    require(bounded(root/'pre-bind.txt', 512)==expected.encode('ascii'), 'checks_scope')
    browser(root/'browser.json',width)
    marker = bounded(root/'target-network.txt',4096)
    lines = marker.decode('ascii').splitlines()
    require(len(lines)==11 and lines[0]=='default_v4=true default_v6=false', 'marker_shape')
    for idx,line in enumerate(lines[1:]):
        step = idx % 5
        engine = 'chromium-390' if idx < 5 else 'webkit-375'
        phase = ('BASE','OFF1','ON1','OFF2','ON2')[step]
        nav,fetch = ('false','REJECTED') if step%2 else ('true','200')
        prefix = f'{engine} {phase} navigator={nav} online={step//2} offline={(step+1)//2} fetch={fetch} ms='
        require(re.fullmatch(re.escape(prefix)+r'[0-9]{1,6}',line), 'marker_shape')
    result = dict(case='ASG-1',status='PASS',width=width,run=run_id,job_id=job,attempt=1,overlay=overlay,pin=overlay_lock,
                  target=TARGET,gateway=GATEWAY,worker=WORKER,pair=PAIR,fixture=BROWSER,
                  oracle=check['oracle'],nonce=nonce,lan=check['lan'],audit=check['audit'],cleanup=check['cleanup'],
                  marker=hashlib.sha256(marker).hexdigest(), cell=hashlib.sha256(checks).hexdigest())
    # The outer caller must observe real child rc=0 and recheck empty project before this action.
    with (root/'cell-seal.json').open('x', encoding='utf-8') as f:
        f.write(json.dumps(result, sort_keys=True)+'\n')


def main(argv):
    action,*args = argv
    if action=='oracle' and len(args)==4:
        path,run,nonce,width=args
        print(oracle(path,run,nonce,int(width)))
    elif action=='diagnostic' and len(args)==2:
        diagnostic(args[0],int(args[1]))
    elif action=='browser' and len(args)==2:
        browser(args[0],int(args[1]))
    elif action=='seal' and len(args)==8:
        root,width,*scope=args
        seal(root,int(width),*scope)
    else:
        raise ValueError('input')


if __name__=='__main__':
    try:
        main(sys.argv[1:])
    except (ValueError, TypeError, OSError, KeyError) as e:
        code = e.args[0] if type(e) is ValueError and len(e.args)==1 else None
        print('ASG1_RECEIPT_'+(code.upper() if code in {'file','changed','duplicate','receipt_lines','oracle_scope','oracle_actor',
                'oracle_courses','oracle_roster','browser_status','checks_shape','checks_scope','checks_id','checks_failed',
                'seal_pin','marker_shape','input'} else 'INVALID'),file=sys.stderr)
        sys.exit(1)

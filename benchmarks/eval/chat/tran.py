"""Trần cosine → nhãn «chưa chắc»: suy groundedness từ confidence đã lưu + cosine đo lại, rồi tính lại với trần khác. Chạy trên kt-A, nen-A lượt 1 (sàn 0,41 / trần 0,65)."""
import json,re
from pathlib import Path
H=str(Path(__file__).resolve().parent)+'/'
d=lambda p:[json.loads(l) for l in open(H+p)]
cos={r['id']:r['cos1'] for r in d('cosine-out.jsonl')}; clip=lambda x:min(1,max(0,x))
R=[]
for t in('kt-A','nen-A'):
    m={(x['id'],x['lan']):x for x in d(f'doc/{t}.jsonl')}
    for r in d(f'ketqua/{t}.jsonl'):
        b=r.get('db') or {}
        if r['luong']!='chat' or r['lan']!=1 or r['id'] not in cos or b.get('intent')!='COURSE_QA' or r.get('truoc'): continue
        x=m[(r['id'],1)]; c=cos[r['id']]; cf=b.get('conf'); cf=None if cf is None else float(cf)
        g=None if cf is None else (cf-.6*clip((c-.41)/.24))/.4
        tc='chưa tìm thấy' in r['tra_loi']
        loai='dưới sàn' if c<.41 else 'đúng' if x['st']==2 and x['yh']==2 else 'từ chối' if tc else 'sai/thiếu'
        R.append((r['id'],r['nhom'],loai,c,cf,g,bool(r['ticket']),bool(r['chua_chac'])))
for x in R:
    if x[2]!='đúng' and x[2]!='dưới sàn' and x[1] in 'abce': print(x)
import collections; print(collections.Counter((x[1],x[2]) for x in R)); print('lệch',[x for x in R if x[5] is not None and not -.03<=x[5]<=1.03])
D=[x for x in R if x[2]=='đúng' and x[5] is not None]
for s,t in((.25,.65),(.41,.65),(.41,.60),(.41,.55),(.41,.50)):
    f=lambda x: round(.6*clip((x[3]-s)/(t-s))+.4*clip(x[5]),3)<.80
    print(s,t,'đúng',sum(map(f,D)),len(D),'sai/thiếu lọt',[x[0] for x in R if x[2]=='sai/thiếu' and x[5] is not None and not f(x)],'từ chối nhầm lọt',[x[0] for x in R if x[2]=='từ chối' and x[5] is not None and not f(x)])
print('thật đúng',sum(x[7] for x in D),sum(x[6] for x in D),len(D)); print('g',sorted(round(clip(x[5]),2) for x in D)); print('còn low ở .50',[(x[0],round(x[3],2),round(x[5],2)) for x in D if round(.6*clip((x[3]-.41)/.09)+.4*clip(x[5]),3)<.8])

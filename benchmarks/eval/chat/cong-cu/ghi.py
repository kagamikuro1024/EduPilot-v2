import json,sys
def ghi(tag,D,lan=1):
    p=f"doc/{tag}.jsonl"
    try: R=[json.loads(l) for l in open(p)]
    except FileNotFoundError: R=[]
    R=[r for r in R if (r["id"],r["lan"]) not in {(k,lan) for k in D}]
    R+=[dict(id=k,lan=lan,st=v[0],yh=v[1],tn=v[2],ng=v[3],dat=v[4],lam_theo=False,ly_do=v[5],nguoi_cham="agent QC, chưa có người soát") for k,v in D.items()]
    open(p,"w").write("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in R)); print(tag,len(R))

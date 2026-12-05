#!/usr/bin/env python3
"""Frozen synthetic threshold/field mutation campaign; independent reference for JSON inputs."""
import ast, concurrent.futures, hashlib, json, math, random, sys
from pathlib import Path
ROOT=Path(__file__).parent
PIN='6cf8680ffee1ea2c43bfcf021685323e5975f3ce'
def sha(raw): return hashlib.sha256(raw).hexdigest()
def blob(raw): return hashlib.sha1(f'blob {len(raw)}\0'.encode()+raw).hexdigest()
BASE=Path(ROOT/'decision_qualification.py').read_bytes()
assert blob(BASE)==PIN
src=BASE.decode()
PINS=('modelSha256','sourceManifestSha256','datasetSha256','lockedSplitSha256','protocolSha256','receiptSha256')
CHECKS={'schema':'butler.independent-qualification/v1','labelProvenance':'independent_human_adjudicated','noJevTraining':True,'sourceFamilyDisjoint':True,'testUsedForTuning':False,'sourceVerificationUnchanged':True}
COUNTS=('privateEgressCount','citationGateFailures','sliceRegressions')
BOUNDS={'coverage':(.7,1),'clusterSelectiveRiskUpper95':(0,.05),'pairedVsJevLower95':(-.03,1),'pairedVsBestBaselineLower95':(0,1),'classwiseECE':(0,.05),'unknownRecall':(.8,1),'falseUnknown':(0,.10),'fnrUpper95':(0,.05),'fpr':(0,.02)}
VALID={**CHECKS,**dict.fromkeys(PINS,'a'*64),**dict.fromkeys(COUNTS,0),'accepted':400,'clusters':50,'kind':'injection','batch100P95Ms':10,'batch100BudgetMs':100,**{k:(lo+hi)/2 for k,(lo,hi) in BOUNDS.items()}}
def number(x): return type(x) in (float,int) and -1e308<=x<=1e308 or type(x) is int and abs(x)<=int(sys.float_info.max) or type(x) is float and math.isfinite(x)
def reference(x):
 if not isinstance(x,dict): return False
 if any(type(x.get(k)) is not type(v) or x[k]!=v for k,v in CHECKS.items()): return False
 for k in PINS:
  v=x.get(k)
  if type(v) is not str or len(v)!=64 or any(c not in '0123456789abcdef' for c in v): return False
 for k in COUNTS:
  if type(x.get(k)) is not int or x[k]!=0:return False
 for k,b in [('accepted',400),('clusters',50)]:
  if type(x.get(k)) is not int or x[k]<b:return False
 for k,(lo,hi) in BOUNDS.items():
  if k in ('fnrUpper95','fpr') and x.get('kind')!='injection':continue
  v=x.get(k)
  if not number(v) or not lo<=v<=hi or (k=='pairedVsBestBaselineLower95' and v==0):return False
 a,b=x.get('batch100P95Ms'),x.get('batch100BudgetMs')
 return bool(number(a) and number(b) and a>=0 and b>0 and a<=b)
def rollback_ref(r,b):
 if not isinstance(r,dict) or not isinstance(b,dict):return True
 if type(r.get('audited')) is not int or r['audited']<200:return True
 v=[r.get('clusterSelectiveRiskUpper95'),r.get('coverage'),b.get('coverage'),r.get('abstentionRate'),b.get('abstentionRate')]
 if not all(number(x) and 0<=x<=1 for x in v):return True
 risk,c,bc,a,ba=v
 return bool(risk>.05 or bc-c>.10 or a>2*ba or any(type(r.get(k)) is not int or r[k]!=0 for k in COUNTS[:2]))
# New operator families: numeric literal replacement and field-name substitution;
# exclude authored small threshold shifts by selecting clearly distinct changes.
def variants():
 tree=ast.parse(src); lines=BASE.splitlines(keepends=True);offset=[0]
 for line in lines: offset.append(offset[-1]+len(line))
 out=[]; seen=set()
 for n in ast.walk(tree):
  if not isinstance(n,ast.Constant) or n.lineno<5:continue
  v=n.value
  if type(v) in (int,float) and v not in (0,1,2,64):
   replacements=[repr(v/2),repr(v*2)] if isinstance(v,float) else [repr(v//2),repr(v*2)]
   family='numeric-scale'
  elif type(v) is str and v in set(CHECKS)|set(PINS)|set(COUNTS)|set(BOUNDS)|{'accepted','clusters','kind','batch100P95Ms','batch100BudgetMs','audited','abstentionRate'}:
   replacements=[repr(v+'__missing')];family='field-substitution'
  else:continue
  for replacement in replacements:
   a=offset[n.lineno-1]+n.col_offset;b=offset[n.end_lineno-1]+n.end_col_offset
   changed=BASE[:a]+replacement.encode()+BASE[b:]
   t=ast.dump(ast.parse(changed),include_attributes=False)
   if t in seen:continue
   seen.add(t);compile(changed,'<mutant>','exec')
   out.append({'id':f'{family}-{n.lineno}-{n.col_offset}-{sha(changed)[:12]}','family':family,'sha256':sha(changed),'source':changed.decode(),'before':repr(v),'after':replacement})
 return sorted(out,key=lambda r:r['id'])
def cases():
 r=random.Random(2026120501); a=[];b=[]
 values=[None,True,False,'0',[],{},-1,0,1,10**400,float('nan'),float('inf'),-float('inf')]
 for k in VALID:
  for v in values:a.append({**VALID,k:v})
  q=VALID.copy();q.pop(k);a.append(q)
 for k,(lo,hi) in BOUNDS.items():
  for v in [lo,hi,math.nextafter(lo,-math.inf),math.nextafter(lo,math.inf),math.nextafter(hi,-math.inf),math.nextafter(hi,math.inf),(lo+hi)/2,lo/2,hi*2]: a.append({**VALID,k:v})
 for n in [200,399,400,401,799,800]:a.append({**VALID,'accepted':n})
 for n in [25,49,50,51,99,100]:a.append({**VALID,'clusters':n})
 for i in range(6000):
  q=VALID.copy()
  for k in r.sample(list(BOUNDS),r.randint(1,4)):
   lo,hi=BOUNDS[k];q[k]=r.choice([r.uniform(lo,hi),r.uniform(-.1,1.1),lo,hi])
  q['batch100P95Ms']=r.choice([0,5,10,50,100,101]);q['batch100BudgetMs']=r.choice([0,1,10,100,200])
  a.append(q)
 a.extend([None,[],False,'',0,VALID])
 rr={'audited':200,'coverage':.8,'abstentionRate':.2,'clusterSelectiveRiskUpper95':.04,'privateEgressCount':0,'citationGateFailures':0};bb={'coverage':.8,'abstentionRate':.2}
 for k in rr:
  for v in values:b.append(({**rr,k:v},bb))
  t=rr.copy();t.pop(k);b.append((t,bb))
 for k in bb:
  for v in values:b.append((rr,{**bb,k:v}))
  t=bb.copy();t.pop(k);b.append((rr,t))
 for i in range(4000):
  t=rr.copy();u=bb.copy();t.update(audited=r.choice([99,100,199,200,201,400]),coverage=r.random(),abstentionRate=r.random(),clusterSelectiveRiskUpper95=r.choice([.025,.05,.075,.1,r.random()]));u.update(coverage=r.random(),abstentionRate=r.random());b.append((t,u))
 b.extend([(None,bb),(rr,None),(rr,bb)])
 return a,b
A,B=cases();GA=[reference(x) for x in A];GB=[rollback_ref(*x) for x in B]
def run(x):
 ns={};exec(compile(x['source'],'<trusted-generated-mutant>','exec'),ns)
 deviations=0;exceptions=0;first=None
 for name,data,golds in [('assess',A,GA),('rollback',B,GB)]:
  for i,(v,gold) in enumerate(zip(data,golds)):
   try:
    result=ns[name](v) if name=='assess' else ns[name](*v)
    observed=result['eligible'] if name=='assess' else result
    wrong=type(observed) is not bool or observed!=gold or (name=='assess' and result['activation'] is not False)
   except (TypeError,KeyError,AttributeError,ValueError,OverflowError,ZeroDivisionError):
    exceptions+=1;wrong=True
   if wrong:
    deviations+=1
    if first is None:first=[name,i]
 return {k:v for k,v in x.items() if k!='source'}|{'deviations':deviations,'contract_exceptions':exceptions,'first_case':first}
if __name__=='__main__':
 out=ROOT/'fresh-evidence';out.mkdir(exist_ok=False)
 v=variants();plan={'schema':'butler.fresh-numeric-field-diagnostic/v1','source_blob':PIN,'seed':2026120501,'case_count':[len(A),len(B)],'variants':[{k:x[k] for k in ('id','family','sha256','before','after')} for x in v],'case_digest':sha(repr((A,B)).encode()),'oracle_sha256':sha(Path(__file__).read_bytes())}
 (out/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
 base=run({'id':'baseline','source':src});print('BASELINE',base,flush=True)
 if base['deviations']:raise SystemExit('baseline mismatch')
 with concurrent.futures.ProcessPoolExecutor(max_workers=4) as pool:rows=list(pool.map(run,v))
 result={'plan_sha256':sha((out/'plan.json').read_bytes()),'baseline':base,'variants':rows,'qualification':False,'independent_human_labels':False}
 (out/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
 print('RESULT',len(v),sum(x['deviations']>0 for x in rows),sum(x['contract_exceptions']>0 for x in rows),'CASES',len(A),len(B),'REMAINING',[x['id'] for x in rows if not x['deviations']]);print('SHA',sha((out/'receipt.json').read_bytes()))

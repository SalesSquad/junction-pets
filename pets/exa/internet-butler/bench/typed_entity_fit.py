#!/usr/bin/env python3
"""Fit only newly sourced group-disjoint package entity/field research decisions."""
import os
for n in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):os.environ[n]='1'
import json,hashlib,time, pathlib
import numpy as np, scipy, sklearn
import typed_encoder as enc
from scipy.special import softmax
P=pathlib.Path
def sha(b):return hashlib.sha256(b).hexdigest()
def need(x,m):
 if not x:raise ValueError(m)
TRAIN_PIN='cf10b311bef7cc652c46f06032410b44b0b43a5f980f33bffb75ab2e2b9e5359'
SOURCE_PIN='a4825d1299caf74858fd89a501ca8d7c508a672d7308e9674f6f00c4b03a4a1e'
INC_PIN='2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f'
OPTIONS=['Source-bound field present','Source-bound field unknown','Conflict across the same entity field']; STATES=['present','unknown','conflict']
def blind(rows):return [{**x,'source':'Evidence not provided.'} for x in rows]
def scores(p,rows,blind_input=False):
 out=[]
 for r in rows:
  src='Evidence not provided.' if blind_input else r['source']
  prepared=enc.prepare_source(p,src)
  z=enc.score_prepared(p,prepared,src,r['question'],r['options'])
  if not np.isfinite(z).all():raise ValueError('invalid model score')
  out.append(z)
 return out
def rank(z,options):
 z=np.asarray(z);top=np.flatnonzero(z==z.max())
 return 'unknown' if len(top)!=1 else STATES[OPTIONS.index(options[int(top[0])])]
def lexical(r):
 src=enc.VEC.transform([r['source']]);qs=enc.VEC.transform([r['question']+'\n'+x for x in r['options']])
 return (qs@src.T).toarray().ravel()
def scoped(r):
 vals={x['value'] for x in r['records'] if x['entity']==r['entity'] and x['field']==r['field']}
 return 'unknown' if not vals else 'present' if len(vals)==1 else 'conflict'
def metric(rows,zs=None,states=None):
 vals=states if states is not None else [rank(z,r['options']) for r,z in zip(rows,zs)]
 return {'rows':len(rows),'correct':sum(v==r['state'] for r,v in zip(rows,vals)),'wrongPresent':sum(v=='present' and r['state']!='present' for r,v in zip(rows,vals)),
 'presentCorrect':sum(v==r['state']=='present' for r,v in zip(rows,vals)),'unknownCorrect':sum(v==r['state']=='unknown' for r,v in zip(rows,vals)),
 'conflictCorrect':sum(v==r['state']=='conflict' for r,v in zip(rows,vals))}
def main():
 need(sha(P('typed_encoder.py').read_bytes())==SOURCE_PIN,'encoder source pin')
 raw=P('training-groups.json').read_bytes();need(sha(raw)==TRAIN_PIN,'training input pin')
 groups=json.loads(raw);train,dev=groups['train'],groups['development']
 need(len(train)==648 and len(dev)==210,'fixed family dataset')
 need(not {r['family'] for r in train}&{r['family'] for r in dev},'family overlap')
 for r in train+dev:
  need(scoped(r)==r['state'] and r['options'][r['gold'][0]]==OPTIONS[STATES.index(r['state'])],'label construction')
 incumbent,_=enc.load_model('incumbent.json',expected_sha256=INC_PIN)
 tr=enc.pack(train);dv=enc.pack(dev);bt=enc.pack(blind(train));bd=enc.pack(blind(dev))
 result={'schema':'butler.typed-entity-v2-fit/v1','sourceSha256':SOURCE_PIN,'incumbentSha256':INC_PIN,'trainingSha256':TRAIN_PIN,'seed':20261208,'epochs':5,'batch':64,
 'runtime':{'numpy':np.__version__,'scipy':scipy.__version__,'sklearn':sklearn.__version__},
 'development':{},'fits':{},'trainingKind':'source-derived present + synthetic matched withdrawal/conflict; no human semantic gold','productionEligible':False}
 result['development']['lexical']=metric(dev,zs=[lexical(r) for r in dev]);result['development']['scoped']=metric(dev,states=[scoped(r) for r in dev])
 result['development']['incumbent']=metric(dev,zs=scores(incumbent,dev))
 for name,initial,x,y,blindflag in [('scratch',None,tr,dv,False),('warm',incumbent,tr,dv,False),('evidenceBlind',None,bt,bd,True)]:
  t=time.monotonic();p,h=enc.fit(x,y,epochs=5,seed=20261208,batch=64,initial=initial)
  need(len(h)==5,'fit complete')
  path=P(name+'.json');enc.save_model(path,p,{'researchOnly':True,'trainingSha256':TRAIN_PIN,'variant':name,'seed':20261208})
  pin=sha(path.read_bytes());q,_=enc.load_model(path,expected_sha256=pin)
  need(all(np.array_equal(q[k],p[k]) for k in p),'checkpoint replay')
  dm=metric(dev,zs=scores(q,dev,blindflag));nll=min(x['dev']['nll'] for x in h)
  result['development'][name]=dm;result['fits'][name]={'checkpointSha256':pin,'checkpointBytes':path.stat().st_size,'history':h,'devNll':nll,'seconds':time.monotonic()-t}
 # Predeclared model selection uses dev NLL only, never independent heldout.
 result['selectedByDevNll']=min(('scratch','warm'),key=lambda k:(result['fits'][k]['devNll'],k))
 P('fit-receipt.json').write_text(json.dumps(result,indent=2,sort_keys=True,allow_nan=False)+'\n')
 print('SELECTED',result['selectedByDevNll'],'dev',result['development'])
if __name__=='__main__':main()

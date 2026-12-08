#!/usr/bin/env python3
"""Label-free inference with frozen owned typed v2 research checkpoints and controls."""
import os
for n in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):os.environ[n]='1'
import argparse,json,hashlib
from pathlib import Path
import numpy as np
import typed_encoder as enc
from scipy.special import softmax
def sha(b):return hashlib.sha256(b).hexdigest()
def need(x,m):
 if not x:raise ValueError(m)
PINS={'incumbent':'2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f','scratch':'4f84367f1a805d42564077366747c34ac3ee5228a45ef0ac1c207b76ebba11be','warm':'480bf2878b4f2ca1121eb3be0e76865486662f7b1d2199221ccf70eacb4d83e5','evidenceBlind':'aa5a070c33290d66de9ef2eabf585473d70f9bb4c4811b50a6558ec0f506d143'}
OPT=['Source-bound field present','Source-bound field unknown','Conflict across the same entity field'];STATES=['present','unknown','conflict']
def serialize(rs):return '\n\n'.join(f"Entity: {x['entity']}\nField: {x['field']}\nValue: {x['value']}" for x in rs)
def state(options,z):
 z=np.asarray(z);need(z.shape==(3,) and np.isfinite(z).all(),'score')
 # Tied rank abstains; report tie, not a selected model status.
 top=np.flatnonzero(z==z.max());best=int(top[0]) if len(top)==1 else None
 return {'state':'unknown' if best is None else STATES[OPT.index(options[best])],'optionIndex':best,'tie':best is None,'scores':[float(v) for v in z]}
p=argparse.ArgumentParser();p.add_argument('--input',type=Path,required=True);p.add_argument('--input-sha256',required=True);p.add_argument('--checkpoint-dir',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
need(sha(Path(enc.__file__).read_bytes())=='a4825d1299caf74858fd89a501ca8d7c508a672d7308e9674f6f00c4b03a4a1e','exact owned source')
raw=a.input.read_bytes();need(sha(raw)==a.input_sha256,'input digest')
rows=json.loads(raw);need(isinstance(rows,list) and 1<=len(rows)<=256 and len({r['id'] for r in rows})==len(rows),'rows')
expected={'id','family','locale','entity','field','question','records','source','options'}
models={k:enc.load_model(a.checkpoint_dir/(k+'.json'),expected_sha256=v)[0] for k,v in PINS.items()}
result=[]
for r in rows:
 need(set(r)==expected and r['locale'] in ('en','fi') and isinstance(r['records'],list) and 1<=len(r['records'])<=16,'label-free fields')
 need(set(r['options'])==set(OPT) and len(r['options'])==3,'option identity')
 need(all(all(isinstance(x.get(k),str) and '\n' not in x[k] and '\r' not in x[k] for k in ('entity','field','value')) and x.get('sourceId') and x.get('sourcePin') for x in r['records']),'record identity')
 need(serialize(r['records'])==r['source'],'source projection')
 src=r['source'];opts=r['options'];q=r['question'];arms={}
 for k,m in models.items():
  ev='Evidence not provided.' if k=='evidenceBlind' else src
  z=enc.score_prepared(m,enc.prepare_source(m,ev),ev,q,opts)
  arms[k]=state(opts,z)
 x=enc.VEC.transform([src]);v=enc.VEC.transform([q+'\n'+o for o in opts])
 arms['lexical']=state(opts,(v@x.T).toarray().ravel())
 values={x['value'] for x in r['records'] if x['entity']==r['entity'] and x['field']==r['field']}
 scoped='unknown' if not values else 'present' if len(values)==1 else 'conflict'
 arms['scoped']={'state':scoped,'optionIndex':opts.index(OPT[STATES.index(scoped)]),'tie':False}
 result.append({'id':r['id'],'family':r['family'],'locale':r['locale'],'arms':arms})
body={'schema':'butler.typed-entity-label-free-predictions/v1','inputSha256':a.input_sha256,'checkpoints':PINS,'selectedByDevNll':'scratch','labelsOpened':False,'fitDuringInference':False,'productionEligible':False,'rows':result}
a.out.write_text(json.dumps(body,sort_keys=True,indent=2,allow_nan=False)+'\n')
print('label-free rows',len(result))

#!/usr/bin/env python3
"""Join independently sealed labels after immutable typed-encoder prediction commitment."""
import argparse,json,hashlib
from pathlib import Path
def need(x,m):
 if not x:raise ValueError(m)
def load(p,pin):
 b=p.read_bytes();need(hashlib.sha256(b).hexdigest()==pin,'digest');return json.loads(b)
p=argparse.ArgumentParser();p.add_argument('--predictions',type=Path,required=True);p.add_argument('--predictions-sha256',required=True);p.add_argument('--labels',type=Path,required=True);p.add_argument('--labels-sha256',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
pr=load(a.predictions,a.predictions_sha256);labels=load(a.labels,a.labels_sha256)
need(pr['labelsOpened'] is False and not pr['fitDuringInference'],'frozen predictions')
if isinstance(labels,dict):labels=labels['labels']
need(isinstance(labels,list),'labels')
P={r['id']:r for r in pr['rows']};G={r['id']:r for r in labels}
need(len(P)==len(pr['rows'])==len(G)==len(labels) and P.keys()==G.keys(),'id coverage')
out=[]
for id in sorted(P):
 r=P[id];g=G[id];gold=g['gold'];gold=gold[0] if isinstance(gold,list) else gold
 need(g['state'] in ('present','unknown','conflict') and type(gold) is int and 0<=gold<3,'sealed state/index')
 arms={}
 for k,v in r['arms'].items():
  state=v['state'];idx=v['optionIndex'];ok=state==g['state']
  # Ties are unknown abstentions, state equality reported independently of index.
  if idx is not None:need((idx==gold)==ok,'state/index inconsistency')
  arms[k]={'state':state,'correct':ok,'wrongPresent':state=='present' and not ok,'tie':v.get('tie',False)}
 out.append({'id':id,'family':r['family'],'locale':r['locale'],'expectedState':g['state'],'arms':arms})
summary={}
groups={'all':out,'en':[r for r in out if r['locale']=='en'],'fi':[r for r in out if r['locale']=='fi']}
for f in sorted({r['family'] for r in out}):groups['family:'+f]=[r for r in out if r['family']==f]
for k,rs in groups.items():
 x={'rows':len(rs),'expected':{s:sum(r['expectedState']==s for r in rs) for s in ('present','unknown','conflict')},'arms':{}}
 for m in ('lexical','incumbent','scratch','warm','evidenceBlind','scoped'):
  u=[r['arms'][m] for r in rs]
  accepted=sum(v['state']=='present' for v in u);wrong=sum(v['wrongPresent'] for v in u)
  x['arms'][m]={'correct':sum(v['correct'] for v in u),'wrongPresent':wrong,'predictedPresent':accepted,
    'presentPrecision':None if not accepted else (accepted-wrong)/accepted,'ties':sum(v['tie'] for v in u),
    'presentCorrect':sum(r['expectedState']=='present' and r['arms'][m]['correct'] for r in rs),
    'unknownCorrect':sum(r['expectedState']=='unknown' and r['arms'][m]['correct'] for r in rs),
    'conflictCorrect':sum(r['expectedState']=='conflict' and r['arms'][m]['correct'] for r in rs)}
 summary[k]=x
result={'schema':'butler.typed-entity-sealed-eval/v1','selectedByDevNll':pr['selectedByDevNll'],'predictionsSha256':a.predictions_sha256,'sealedLabelsSha256':a.labels_sha256,'summary':summary,'rows':out,'productionEligible':False,'semanticSupportEstablished':False}
a.out.write_text(json.dumps(result,sort_keys=True,indent=2,allow_nan=False)+'\n')
print(json.dumps(summary['all'],sort_keys=True))

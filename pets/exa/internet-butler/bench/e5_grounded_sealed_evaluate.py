#!/usr/bin/env python3
"""Join separately sealed literal-span labels only after prediction commitment."""
import argparse,hashlib,json
from pathlib import Path
def die(v,m):
 if not v:raise ValueError(m)
def load(path,pin):
 b=path.read_bytes();die(hashlib.sha256(b).hexdigest()==pin,'digest '+str(path))
 return json.loads(b)
p=argparse.ArgumentParser();p.add_argument('--predictions',type=Path,required=True);p.add_argument('--predictions-sha256',required=True);p.add_argument('--labels',type=Path,required=True);p.add_argument('--labels-sha256',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
pred=load(a.predictions,a.predictions_sha256);gold=load(a.labels,a.labels_sha256)
die(pred['labelsOpened'] is False and not pred['fit'],'prediction metadata')
die(isinstance(gold,list),'sealed label list')
G={r['id']:r for r in gold};P={r['id']:r for r in pred['rows']}
die(len(G)==len(gold)==len(P)==len(pred['rows']) and G.keys()==P.keys(),'row coverage')
out=[]
for id in sorted(G):
 g=G[id];r=P[id]
 die(g['state'] in ('present','unknown','conflict'),'label state')
 expected={(x['documentId'],x['startByte'],x['endByte'],str(x['answer'])) for x in g['answers']}
 die(bool(expected)==(g['state']!='unknown'),'label span state')
 targets={x[0] for x in expected}
 arms={}
 for k,v in r['arms'].items():
  selected={(x['documentId'],x['startByte'],x['endByte'],str(x['value'])) for x in v.get('selections',[])}
  state=v['state']
  span_exact=selected==expected
  state_correct=state==g['state']
  exact=state_correct and span_exact
  if state not in ('refused',):
   die(v.get('sourceBytesMatched') and v.get('extractionReplayed') and not v.get('semanticSupportEstablished'),'audit replay metadata')
  arms[k]={'state':state,'stateCorrect':state_correct,'spanExact':span_exact,'strictCorrect':exact,
   'accepted':state=='present','wrongSupport':state=='present' and not exact,'missingExpected':len(expected-selected),'extraSelected':len(selected-expected)}
 out.append({'id':id,'locale':r['locale'],'expectedState':g['state'],'targets':sorted(targets),'lexicalHit1':bool(targets&set(r['lexicalRawRank'][:1])),'lexicalHit3':bool(targets&set(r['lexicalRawRank'][:3])),
  'e5Hit1':bool(targets&set(r['e5RawRank'][:1])),'e5Hit3':bool(targets&set(r['e5RawRank'][:3])),
  'e5RankingInvalid':r['e5RankingInvalid'],'arms':arms})
summary={}
for locale in ('all','en','fi'):
 rr=[r for r in out if locale=='all' or r['locale']==locale]
 present=[r for r in rr if r['expectedState']=='present'];unknown=[r for r in rr if r['expectedState']=='unknown'];conflict=[r for r in rr if r['expectedState']=='conflict']
 s={'rows':len(rr),'present':len(present),'unknown':len(unknown),'conflict':len(conflict),'rankingInvalid':sum(r['e5RankingInvalid'] for r in rr),
 'rawRank':{m:{'top1':sum(r[m+'Hit1'] for r in present),'top3':sum(r[m+'Hit3'] for r in present)} for m in ('lexical','e5')},'arms':{}}
 for m in ('lexical','e5','fullSelector','evidenceBlind'):
  x=[r['arms'][m] for r in rr];known=[r['arms'][m] for r in present]
  accepted=sum(v['accepted'] for v in x);wrong=sum(v['wrongSupport'] for v in x)
  s['arms'][m]={'strictCorrect':sum(v['strictCorrect'] for v in x),'accepted':accepted,'wrongSupport':wrong,'supportPrecision':None if not accepted else (accepted-wrong)/accepted,
  'correctKnown':sum(v['strictCorrect'] for v in known),'unknownCorrect':sum(r['arms'][m]['strictCorrect'] for r in unknown),'conflictCorrect':sum(r['arms'][m]['strictCorrect'] for r in conflict),
  'refusedInvalid':sum(v['state']=='refused' for v in x),'stateCorrect':sum(v['stateCorrect'] for v in x)}
 summary[locale]=s
result={'schema':'butler.e5-grounded-sealed-evaluation/v1','candidateFreeze':pred['candidateFreeze'],'predictionsSha256':a.predictions_sha256,'labelsSha256':a.labels_sha256,'summary':summary,'rows':out,'fit':False,'trainingEligible':False,'productionEligible':False}
a.out.write_text(json.dumps(result,sort_keys=True,indent=2,allow_nan=False)+'\n')
print(json.dumps(summary,sort_keys=True))

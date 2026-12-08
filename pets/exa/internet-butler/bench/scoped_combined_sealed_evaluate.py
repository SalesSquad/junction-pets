#!/usr/bin/env python3
"""Score exact scope decisions from frozen label-free commitment after label release."""
import argparse,json,hashlib
from pathlib import Path
def need(x,m):
 if not x:raise ValueError(m)
def load(p,pin):
 b=p.read_bytes();need(hashlib.sha256(b).hexdigest()==pin,'digest');return json.loads(b)
p=argparse.ArgumentParser();p.add_argument('--predictions',type=Path,required=True);p.add_argument('--predictions-sha256',required=True);p.add_argument('--labels',type=Path,required=True);p.add_argument('--labels-sha256',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
pred=load(a.predictions,a.predictions_sha256);gold=load(a.labels,a.labels_sha256)
need(pred['labelsOpened'] is False,'prediction commitment')
G={r['id']:r for r in gold['labels']};P={r['id']:r for r in pred['rows']}
need(len(G)==len(gold['labels'])==len(P)==len(pred['rows']) and G.keys()==P.keys(),'row coverage')
mapping={'other_entity':'different_entity','missing_field':'field_missing','exact_value':'literal'}
def key(x):return (x['sourceId'],x['start'],x['end'],x['sha256'],json.dumps(x['value'],sort_keys=True,ensure_ascii=False))
out=[]
for id in sorted(G):
 g=G[id];r=P[id]
 need(g['locale']==r['language'] and r['sourceBytesMatched'] and r['extractionReplayed'],'replay/locale')
 need(r['defaultAnswerState']==r['e5AnswerState'],'discovery changed state')
 expected={key(x) for x in g['expectedAnchors']};selected={key(x) for x in r['selectedAnchors']}
 obs=[[x['sourceId'],x['status']] for x in r['scopeObservations']]
 expectedObs=[[s,mapping[v]] for s,v in g['scopeStatus']]
 state=r['e5AnswerState']==g['answerState'];anchors=selected==expected;scope=obs==expectedObs
 out.append({'id':id,'locale':r['language'],'family':g['family'],'expectedState':g['answerState'],'predictedState':r['e5AnswerState'],'stateCorrect':state,'anchorsCorrect':anchors,'scopeCorrect':scope,
 'strictCorrect':state and anchors and scope,'e5Available':bool(r['e5Discovery']['e5']['rankedSourceIds']),
 'e5UnavailableSourceOccurrences':len(r['e5Discovery']['e5']['unavailableSourceIds']),'wrongCapture':r['e5AnswerState']=='captured' and not(state and anchors and scope)})
summary={}
for name,rs in [('all',out),('en',[r for r in out if r['locale']=='en']),('fi',[r for r in out if r['locale']=='fi'])]:
 summary[name]={'rows':len(rs),'stateCorrect':sum(r['stateCorrect'] for r in rs),'anchorsCorrect':sum(r['anchorsCorrect'] for r in rs),'scopeCorrect':sum(r['scopeCorrect'] for r in rs),'strictCorrect':sum(r['strictCorrect'] for r in rs),'wrongCaptures':sum(r['wrongCapture'] for r in rs),'e5AvailableRows':sum(r['e5Available'] for r in rs),'e5UnavailableSourceOccurrences':sum(r['e5UnavailableSourceOccurrences'] for r in rs),'expectedStates':{s:sum(r['expectedState']==s for r in rs) for s in ('captured','unknown','conflict')}}
result={'schema':'butler.scoped-combined-heldout-evaluation/v1','candidateFreeze':pred['candidateFreeze'],'predictionsSha256':a.predictions_sha256,'labelsSha256':a.labels_sha256,'summary':summary,'rows':out,'modelPromotion':False,'semanticSupportEstablished':False}
a.out.write_text(json.dumps(result,sort_keys=True,indent=2,allow_nan=False)+'\n')
print(json.dumps(summary,sort_keys=True))

"""Original pinned typed encoder vs previous independent reference. No training."""
import json, sys, hashlib, time
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'gpu'))
from typed_shadow import EncoderBackend, compile_question, decode, SCHEMA, analyze
PIN='2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f'
LABELS=['supported','refuted','conflict','unknown']
backend=EncoderBackend(ROOT/'bench/models/typed-encoder-v2.json',PIN)
reports={}
for line in sys.stdin:
    c=json.loads(line);q=compile_question(c['question']);source=c['source']
    start=time.perf_counter();z,counts=backend.score_batch(source,[q]);elapsed=(time.perf_counter()-start)*1000
    z=z[0];d=decode(q,z,backend.calibration['choice']);p=[d['probabilities'][k] for k in LABELS[:3]]+[d['unknownProbability']]
    actual=LABELS[p.index(max(p))] if p.count(max(p))==1 else 'tie';ref=c['reference'];old=LABELS[ref.index(max(ref))] if ref.count(max(ref))==1 else 'tie'
    r=reports.setdefault(c['split'],{'cases':0,'actualCorrect':0,'referenceCorrect':0,'argmaxMismatches':0,'maxLogitDelta':0.,'withheld':0,'rawKnownErrorsOnUnknownConflict':0,'falseAccepted':0,'byClass':{},'latencyMs':[]})
    r['cases']+=1;r['actualCorrect']+=int(actual==c['gold']);r['referenceCorrect']+=int(old==c['gold']);r['argmaxMismatches']+=int(actual!=old);r['maxLogitDelta']=max(r['maxLogitDelta'],max(abs(a-b) for a,b in zip(z,ref,strict=True)));r['withheld']+=int(d['wouldAbstain']);r['rawKnownErrorsOnUnknownConflict']+=int(c['gold'] in ('unknown','conflict') and actual in ('supported','refuted'));r['falseAccepted']+=int(not d['wouldAbstain'] and actual!=c['gold']);r['latencyMs'].append(elapsed)
    t=r['byClass'].setdefault(c['gold'],{'cases':0,'correct':0});t['cases']+=1;t['correct']+=int(actual==c['gold'])
for r in reports.values():
    times=r.pop('latencyMs');r['p50Ms']=float(np.median(times));r['p95Ms']=float(np.quantile(times,.95))
print(json.dumps({'schema':'butler.original-encoder-comparison/v1','modelSha256':PIN,'results':reports,'productionEligible':False,'trainingAdmitted':False,'activation':False,'independentGoldCount':0},indent=2))

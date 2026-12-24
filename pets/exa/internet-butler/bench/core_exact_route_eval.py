"""Replay the existing structured evidence owner over the exposed EvidenceShift projection.
No model training, no original-source requalification, no new authority.
"""
import argparse
import json
from pathlib import Path
import sys
import hashlib
import types

import numpy as np
import core_e5_experiment as e
from core_native_replay import native_replay

DATASET_SHA = '6917d075dcc38bc67a489a9e5b31f3d80d3115342251a19de0e510d8b4aca373'
PROJECTION_SHA = 'fdaa23ee7b8a31d259159954e46e84bef64c8710dc9d235392882cd506ddac2a'
OWNERS = {'portfolio_grounding':'7d92acaa51f51bbe7045e6b6d88c3c9a6199b5b6','portfolio_json_evidence':'54ceca670a0c59cdd07f2a5d62ae76058ac03a0d'}
SPLITS = {'train':('Cadence','RiveMotionKit','loom','harmaja-wind-lab','taimivideogen','bankmatch'), 'dev':('taimi-native','savi'), 'test':('NativeDesignLab','diagram-studio','youth-employment-observatory')}
GOLD = {'s':'supported','r':'refuted','c':'conflict','u':'unknown'}


def load_owners(directory):
    # Donor source pin before executing the original existing owner code.
    for name,pin in OWNERS.items():
        path=Path(directory)/(name+'.py')
        e.need(name not in sys.modules, 'owner already loaded')
        raw=path.read_bytes()
        e.need(len(raw)<=1024*1024 and hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==pin,'owner source pin')
        mod=types.ModuleType(name);mod.__file__=str(path);sys.modules[name]=mod
        exec(compile(raw,str(path),'exec'),mod.__dict__)
    return sys.modules['portfolio_grounding'],sys.modules['portfolio_json_evidence']


def project(data):
    e.need(data['schema']=='butler.evidence-shift/v1' and data['trainingAdmitted'] is False and data['productionEligible'] is False and data['splits']=={k:list(v) for k,v in SPLITS.items()},'dataset contract')
    rows=[[p['familyId'],p['selector'],p['assertedValue'],[[x['value'] for x in c['evidence']] for c in p['cases']],[c['label'][0] for c in p['cases']]] for p in data['pairs']]
    return b''.join(json.dumps(r,separators=(',',':'),ensure_ascii=False).encode()+b'\n' for r in rows)


def exact_route(ground, owner, family, selector, asserted, values):
    scope=ground.Scope('evidence-shift-projection',family,DATASET_SHA,selector,'scalar','exact')
    docs={}; bindings=[]
    for i,value in enumerate(values):
        # These are deterministic projection fixtures, not the original repository bytes.
        raw=e.canonical({'value':value,'ordinal':i});pin=e.sha(raw)
        docs[(scope.tenant,pin)]=raw;bindings.append(owner.FieldBinding(scope,pin,('value',)))
    result=owner.StructuredEvidence(docs,bindings).evaluate(scope,asserted)
    e.need(result['advisoryOnly'] is True and result['productionEligible'] is False,'owner authority boundary')
    if result['reason']=='conflicting_observations':
        e.need(result['verdict']=='unknown' and not result['citations'],'owner conflict contract')
        return 'conflict' # Diagnostic label only, owner unknown/withhold is unchanged.
    return {'supported':'supported','contradicted':'refuted','unknown':'unknown','abstain':'abstain'}[result['verdict']]


def run(raw,binary,pin,owners):
    e.need(e.sha(raw)==PROJECTION_SHA,'projection identity')
    ground,owner=owners
    rows=[json.loads(x) for x in raw.splitlines()];e.need(len(rows)==45,'pair count')
    # No training and no semantic scoring on exact claims. Only the original
    # owner extraction + comparison determines the result; gold is used afterward.
    grouped={k:[] for k in SPLITS};gold={k:[] for k in SPLITS}
    for family,selector,asserted,values,labels in rows:
        split=next(k for k,fs in SPLITS.items() if family in fs)
        e.need(len(values)==len(labels)==5,'group count')
        grouped[split].extend(exact_route(ground,owner,family,selector,asserted,v) for v in values)
        gold[split].extend(GOLD[x] for x in labels)
    h={'coef':np.zeros((3,1537)).tolist(),'bias':[0.,0.,0.]}
    result={}
    for split,pred in grouped.items():
        r=native_replay(binary,pin,h,.5,pred)
        e.need(r['spanScores']==0 and r['labels']==pred,'exact route native mismatch')
        result[split]={'cases':len(pred),'correct':sum(a==b for a,b in zip(pred,gold[split],strict=True)), 'byClass':{k:{'cases':gold[split].count(k),'correct':sum(a==b==k for a,b in zip(pred,gold[split],strict=True))} for k in e.GOLD},'withheld':r['withheld'],'semanticCalls':0,'rawKnownErrorsOnUnknownConflict':sum(a in ('supported','refuted') and b in ('unknown','conflict') for a,b in zip(pred,gold[split],strict=True))}
    # Typed equality must not collapse booleans, integers, or strings.
    controls=[(True,[1],'refuted'),(1,['1'],'refuted'),('1',[True],'refuted'),(False,[False,False],'supported'),(1,[True,1],'conflict'),(1,[],'unknown'),('x',['x','y'],'conflict'),('x',['y','z'],'conflict')]
    for claim,values,want in controls:e.need(exact_route(ground,owner,'control','field',claim,values)==want,'typed control')
    return {'schema':'butler.core-exact-route-replay/v1','datasetSha256':DATASET_SHA,'projectionSha256':PROJECTION_SHA,'ownerBlobs':OWNERS,'results':result,'typedControls':len(controls),'productionEligible':False,'activation':False,'trainingAdmitted':False,'independentGoldCount':0,'note':'Exposed exact-scalar corpus; projected fixture bytes, not original source readback or semantic generalization.'}


def main():
    a=argparse.ArgumentParser(description=__doc__);g=a.add_mutually_exclusive_group(required=True);g.add_argument('--dataset');g.add_argument('--projection');a.add_argument('--owner-dir',required=True);a.add_argument('--binary',required=True);a.add_argument('--binary-sha',required=True);x=a.parse_args()
    raw=project(e.pinned(x.dataset,DATASET_SHA)) if x.dataset else Path(x.projection).read_bytes()
    print(json.dumps(run(raw,x.binary,x.binary_sha,load_owners(x.owner_dir)),indent=2))

if __name__=='__main__':main()

#!/usr/bin/env python3
"""Experimental continuation on pinned root markers; not release/test proof."""
import argparse, contextlib, hashlib, json, multiprocessing as mp, os, random, re, sys
from pathlib import Path
from collections import defaultdict
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'): os.environ[key]='1'
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'gpu'))
import typed_encoder as enc
import numpy as np
FIELDS=('agent guide','README','build marker','root test marker','lock marker','GitHub directory')
PIN='452fd101984cd479041f19eb3473021ec0b79f1e'
SNAPSHOT_SHA256='d62a8aeba61b7e212d2d7da809732f12a14e7478e2eaba62b63a7648fff1168e'
OPTIONS=('Yes: observed evidence supports the claim','No: observed evidence contradicts the claim',enc.UNKNOWN)
def read_observations(path):
    seen, groups, rows=set(),{},defaultdict(list)
    for line in Path(path).read_text().splitlines():
        split,family,name,sha,flags=line.split('|')
        if split not in ('train','dev','test') or not family or not re.fullmatch(r'[A-Za-z0-9._-]+',name) or not re.fullmatch(r'[0-9a-f]{40}',sha) or not re.fullmatch(r'[01]{6}',flags): raise ValueError('invalid root observation')
        if name.casefold() in seen or groups.setdefault(family,split)!=split: raise ValueError('repository or family leakage')
        seen.add(name.casefold()); rows[split].append((name,sha,flags))
    if set(rows)!={'train','dev','test'} or min(map(len,rows.values()))<3: raise ValueError('missing split or distractors')
    return rows
def render(record,split):
    name,sha,flags=record; pairs=[(f,'present' if x=='1' else 'absent') for f,x in zip(FIELDS,flags)]
    if split=='train': return f'{name} commit {sha}: '+'; '.join(f'{f}={s}' for f,s in pairs)+'.'
    if split=='dev': return f'Observation for {name} at revision {sha}: '+', '.join(f'{s} {f}' for f,s in pairs)+'.'
    return f'At {sha}, inspection of {name} recorded '+'; '.join(f'{f} was {s}' for f,s in pairs)+'.'
def label(records,name,sha,index,claim):
    matches=[r for r in records if r[:2]==(name,sha)]
    if len(matches)!=1: return 2
    return int((matches[0][2][index]=='1')!=claim)
def curriculum(records,split,bound,seed):
    rng=random.Random(seed); rows=[]
    for record in records:
        name,sha,flags=record
        for index,field in enumerate(FIELDS):
            for kind in range(3):
                revision=sha if kind!=2 else sha[:-1]+('1' if sha[-1]=='0' else '0')
                claim=(flags[index]=='1') if kind==0 else (flags[index]!='1') if kind==1 else bool(rng.getrandbits(1))
                others=[r for r in records if r!=record]; same=[r for r in others if (r[2][index]=='1')==claim]
                d=rng.choice(same or others); candidates=[record,d,rng.choice([r for r in others if r!=d])];rng.shuffle(candidates)
                gold=label(candidates,name,revision,index,claim); assert gold==kind
                chosen=[r for r in candidates if r[:2]==(name,revision)] if bound else candidates
                source=' '.join(render(r,split) for r in chosen) or 'No observation for this exact repository and revision.'
                state='present' if claim else 'absent'
                question=(f'Did {name} at {revision} have {field} marked {state}?' if split=='train' else f'For revision {revision} of {name}, is {field} {state}?' if split=='dev' else f'Is the recorded {field} for {name}, commit {revision}, {state}?')
                order=list(range(3));rng.shuffle(order)
                rows.append(dict(source=source,question=question,options=[OPTIONS[j] for j in order],gold=[order.index(gold)],unknown=order.index(2),cluster=name))
    return rows
def arm(args):
    mode,seed,tr,dev,initial,epochs=args
    with open(os.devnull,'w') as f,contextlib.redirect_stdout(f): p,h=enc.fit(tr,dev,epochs=epochs,seed=seed,initial=initial)
    return {'mode':mode,'seed':seed,'updates':h[-1]['steps'],'dev':enc.metrics(enc.score_all(p,dev),dev)},p
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--snapshot',type=Path,required=True);ap.add_argument('--initial',type=Path,required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--workers',type=int,default=4);ap.add_argument('--epochs',type=int,default=6);args=ap.parse_args()
    if not 1<=args.workers<=12 or not 1<=args.epochs<=20: ap.error('bounded worker and epoch limits')
    if hashlib.sha256(args.snapshot.read_bytes()).hexdigest()!=SNAPSHOT_SHA256: ap.error('snapshot does not match pinned observation subset')
    records=read_observations(args.snapshot);p0,_=enc.load_model(args.initial)
    data={m:{k:enc.pack(curriculum(records[k],k,m=='bound',seed)) for k,seed in [('train',91),('dev',92),('test',93)]} for m in ('raw','bound')}
    for k in ('train','dev','test'): assert [x['gold'] for x in data['raw'][k]['rows']]==[x['gold'] for x in data['bound'][k]['rows']]
    tasks=[(m,20261205+i,data[m]['train'],data[m]['dev'],p0,args.epochs) for m in data for i in range(6)]
    with mp.Pool(args.workers) as pool: results=pool.map(arm,tasks)
    args.out.mkdir(parents=True,exist_ok=True)
    report={'schema':'butler.snapshot-evidence-canary/v1','productionEligible':False,'sourceProjectionBlob':PIN,'snapshotSha256':hashlib.sha256(args.snapshot.read_bytes()).hexdigest(),'initialSha256':hashlib.sha256(args.initial.read_bytes()).hexdigest(),'observations':{k:len(v) for k,v in records.items()},'questions':{k:len(v['rows']) for k,v in data['raw'].items()},'workers':args.workers,'epochs':args.epochs,'trials':[r for r,_ in results],'modes':{}}
    for m in data:
        r,p=min((x for x in results if x[0]['mode']==m),key=lambda x:(x[0]['dev']['nll'],x[0]['seed']));d=data[m]['test'];path=args.out/f'{m}.json'
        enc.save_model(path,p,{'experiment':'snapshot-evidence-canary','sourceProjectionBlob':PIN,'seed':r['seed'],'calibration':{'yesno':{'temperature':1,'threshold':1.01}}});q,_=enc.load_model(path);assert np.array_equal(enc.score_all(p,d),enc.score_all(q,d))
        report['modes'][m]={'selectedSeed':r['seed'],'initial':enc.metrics(enc.score_all(p0,d),d),'trained':enc.metrics(enc.score_all(p,d),d),'modelSha256':hashlib.sha256(path.read_bytes()).hexdigest()}
    report['reference']={'accuracy':1.0,'scope':'construction-label exact lookup; not a natural-language parser or release decision'}
    (args.out/'receipt.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='trials'},indent=2))
if __name__=='__main__':main()

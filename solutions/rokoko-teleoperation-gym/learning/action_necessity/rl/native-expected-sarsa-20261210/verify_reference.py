#!/usr/bin/env python3
"""Parity-only replay of the original Rokoko training worlds; no locked evaluation.
Usage: python verify_reference.py /path/to/rl/td_agent.py /path/to/replay 6000
The original source is imported and its TDAgent.update wrapped, not reimplemented.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import time

NAMES=('bias','x','y','goal','vx','vy','x-goal','x-vy','goal-vy','static','static-y','x-static','static-lane','moving','moving-y','x-moving','goallate','age','stale','tile2-xg','tile2-xy','tile2-ym')
FIELDS=('x','y','vx','vy','moving_y','goal_y','static_x','static_y','static_enabled','moving_enabled','age','quality','deadman')

def encode(keys):
    out=[]
    for tag,*values in keys:
        a,b,c=(values+[0,0,0])[:3]
        out.append((NAMES.index(tag)<<12)|(a<<8)|(b<<4)|c)
    return out

def row(obs):
    return ' '.join(str(int(v)) if isinstance(v,bool) else repr(v) for v in (getattr(obs,f) for f in FIELDS))

def git_blob(path):
    b=path.read_bytes()
    return hashlib.sha1(f'blob {len(b)}\0'.encode()+b).hexdigest()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path);p.add_argument('replay',type=Path);p.add_argument('episodes',type=int)
    p.add_argument('--prefix-copy',action='store_true',help='allow the exact training prefix for transport-limited source replay')
    args=p.parse_args();start=time.monotonic()
    assert 20<=args.episodes<=6000
    if args.prefix_copy:
        raw=args.source.read_bytes();h=2166136261
        for byte in raw:h=((h^byte)*16777619)&0xffffffff
        assert (len(raw),h)==(6238,3540722146)
        arena=args.source.parent/'arena.py'
    else:
        assert git_blob(args.source)=='2a89f5a697acf7d1b4b011bbd236a14154b38665'
        arena=args.source.parent.parent/'arena.py'
    assert git_blob(arena)=='3f64453144ef38008b42af1e3c10f02022cded74'
    import sys
    sys.path.insert(0,str(arena.parent))
    spec=importlib.util.spec_from_file_location('reference_td',args.source)
    ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)
    original=ref.TDAgent.update
    steps=0;terminal=0;stale=0;negative=0;max_q=0.0;max_delta=0.0;weight_mismatches=0;greedy_mismatches=0;feature_mismatches=0;non_tie_mismatches=0
    with tempfile.TemporaryFile(mode='w+') as trace,tempfile.TemporaryFile(mode='w+') as expected,tempfile.TemporaryFile(mode='w+') as actual:
        def update(self,o,act,reward,following,done,alpha,eps):
            nonlocal steps,terminal,stale,negative
            f,nf=ref.tile_features(o),ref.tile_features(following)
            choice=self.action(o); qs=[self.q(f,a) for a in range(7)]
            trace.write(f'{act} {reward!r} {alpha!r} {eps!r} {int(done)} {row(o)} {row(following)}\n')
            original(self,o,act,reward,following,done,alpha,eps)
            values=[self.q(s,a) for s in (f,nf) for a in range(8)]
            sorted_q=sorted(qs,reverse=True)
            gap=sorted_q[0]-sorted_q[1] if o.deadman and o.quality>=.8 and o.age<=7 else 1.0
            expected.write(' '.join(map(str,[choice,self.last_delta,sum(len(w) for w in self.weights),*encode(f),*encode(nf),*values,gap]))+'\n')
            steps+=1;terminal+=done;stale+=following.quality<.8 or following.age>7;negative+=reward<0
        ref.TDAgent.update=update
        _,summary=ref.train(episodes=args.episodes)
        trace.seek(0);expected.seek(0)
        subprocess.run([str(args.replay)],stdin=trace,stdout=actual,check=True)
        actual.seek(0)
        for eline,aline in zip(expected,actual,strict=True):
            e=eline.split();a=aline.split();assert len(e)==64 and len(a)==63
            if int(e[0])!=int(a[0]):
                greedy_mismatches+=1;non_tie_mismatches+=float(e[-1])>1e-10
            max_delta=max(max_delta,abs(float(e[1])-float(a[1])))
            weight_mismatches+=e[2]!=a[2]
            feature_mismatches+=sum(x!=y for x,y in zip(e[3:47],a[3:47]))
            max_q=max(max_q,max(abs(float(x)-float(y)) for x,y in zip(e[47:63],a[47:63])))
    result={'schema':'junction.rokoko.native-expected-sarsa-parity/v1','source_td_blob':'2a89f5a697acf7d1b4b011bbd236a14154b38665','source_arena_blob':'3f64453144ef38008b42af1e3c10f02022cded74','source_transport':'verified_training_prefix_fnv32' if args.prefix_copy else 'exact_full_git_blob','scope':'original training worlds only; locked dev/cal/test/OOD not evaluated; synthetic 2D; no physical claim','summary':summary,'transitions':steps,'terminal':terminal,'stale_successor_observations':stale,'negative_rewards':negative,'feature_comparisons':44*steps,'value_comparisons':16*steps,'feature_mismatches':feature_mismatches,'weight_count_mismatches':weight_mismatches,'max_delta_error':max_delta,'max_q_error':max_q,'greedy_mismatches':greedy_mismatches,'non_tie_mismatches':non_tie_mismatches,'elapsed_s':round(time.monotonic()-start,3)}
    print(json.dumps(result,indent=2,sort_keys=True));assert feature_mismatches==weight_mismatches==non_tie_mismatches==0 and max_delta<1e-9 and max_q<1e-9

if __name__=='__main__':main()

#!/usr/bin/env python3
"""Synthetic mask-sequence continuation experiment, never physical identity.

Reuse the source-owned candidate_model logistic optimizer. All masks and
appearance samples here are generated geometric figures, no SAM inference
or camera frames. Calibration and final shifted holdout have disjoint
trajectory families. Do not select or activate a product model from this.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from candidate_model import Example, fit_logistic, _model_score

FEATURES = ("mask_iou", "predicted_mask_iou", "motion_agreement", "area_agreement", "appearance_agreement")
FAMILIES = {
    "train": (("linear", 11701), ("diagonal", 11702), ("slow-drift", 11703)),
    "calibration": (("crossing", 91901), ("accelerating", 91902)),
    "holdout": (("reversal", 132701), ("occluded-reentry", 132702), ("fast-shift", 132703)),
}
N_PER_FAMILY = 96
W = H = 40
EPOCHS = 100
MODEL_SEED = 41


@dataclass(frozen=True)
class Detection:
    # Coordinates are foreground pixels of a synthetic segmentation, not a crop box proxy.
    mask: frozenset[tuple[int, int]]
    color: tuple[float, float, float]


@dataclass(frozen=True)
class Query:
    family: str
    index: int
    # Deliberately shuffled candidate order; truth is only for the experiment oracle.
    features: tuple[tuple[float, ...], ...]
    truth: int | None


def make_mask(x: int, y: int, radius: int, shape: str, partial: bool = False) -> frozenset[tuple[int, int]]:
    return frozenset(
        (i, j) for i in range(x-radius,x+radius+1) for j in range(y-radius,y+radius+1)
        if 0 <= i < W and 0 <= j < H
        and (shape == "box" or shape == "disk" and (i-x)**2+(j-y)**2 <= radius**2
             or shape == "diamond" and abs(i-x)+abs(j-y) <= radius)
        and (not partial or i >= x-1)
    )


def centroid(mask):
    if not mask:
        raise ValueError("empty mask is not a detection")
    return (sum(i for i,_ in mask)/len(mask),sum(j for _,j in mask)/len(mask))


def iou(a,b):
    return len(a&b)/len(a|b) if a or b else 0.0


def pair_features(previous: Detection, current: Detection, candidate: Detection) -> tuple[float, ...]:
    a,b,c = centroid(previous.mask),centroid(current.mask),centroid(candidate.mask)
    dx,dy = round(b[0]-a[0]),round(b[1]-a[1])
    shifted=frozenset((i+dx,j+dy) for i,j in current.mask if 0<=i+dx<W and 0<=j+dy<H)
    distance=math.hypot(c[0]-(b[0]+dx),c[1]-(b[1]+dy))
    motion=math.exp(-distance/6)
    area=min(len(current.mask),len(candidate.mask))/max(len(current.mask),len(candidate.mask))
    appearance=1-sum(abs(x-y) for x,y in zip(current.color,candidate.color))/3
    return (iou(current.mask,candidate.mask),iou(shifted,candidate.mask),motion,area,appearance)


def _clamp(n):
    return min(1.0,max(0.0,n))


def _jitter(rng,color,delta):
    return tuple(_clamp(x+rng.uniform(-delta,delta)) for x in color)


def generate(family: str, seed: int, count: int=N_PER_FAMILY) -> list[Query]:
    rng=random.Random(seed)
    out=[]
    for index in range(count):
        x,y=rng.randint(12,27),rng.randint(12,27)
        d=rng.choice((-1,1))
        if family=="linear": dx,dy,ax,ay=d*rng.randint(1,4),0,0,0
        elif family=="diagonal": dx,dy,ax,ay=d*2,-d*2,0,0
        elif family=="slow-drift": dx,dy,ax,ay=d,0,0,rng.choice((-1,0,1))
        elif family=="crossing": dx,dy,ax,ay=d*3,d,0,0
        elif family=="accelerating": dx,dy,ax,ay=d*2,-d,d*2,0
        elif family=="reversal": dx,dy,ax,ay=d*3,d,-d*5,-d*2
        elif family=="occluded-reentry": dx,dy,ax,ay=d*2,0,rng.choice((-2,2)),d*3
        elif family=="fast-shift": dx,dy,ax,ay=d*4,-d*3,d,-d
        else: raise ValueError("unknown frozen temporal family")
        r=rng.randint(2,4); shape=rng.choice(("box","disk","diamond"))
        color=tuple(rng.uniform(.15,.85) for _ in range(3))
        previous=Detection(make_mask(x,y,r,shape),_jitter(rng,color,.04))
        current=Detection(make_mask(x+dx,y+dy,r,shape,family=="occluded-reentry" and index%3==0),
                          _jitter(rng,color,.08))
        choices=[]
        # Absence deliberately leaves distractors, so recall alone is not useful.
        absent=index%5==0 or family=="occluded-reentry" and index%7==0
        truth=Detection(make_mask(x+2*dx+ax,y+2*dy+ay,r,shape,family=="occluded-reentry" and index%3==1),
                        _jitter(rng,color,.10))
        if not absent and truth.mask:
            choices.append((True,truth))
        # A nearby lookalike with plausible constant-velocity geometry, and a
        # second independent nuisance. Some share the true appearance exactly.
        for j in range(2):
            qx=max(5,min(W-6,x+2*dx+rng.randint(-6,6) if j==0 else rng.randint(8,31)))
            qy=max(5,min(H-6,y+2*dy+rng.randint(-6,6) if j==0 else rng.randint(8,31)))
            same_appearance=(index+j)%3!=0
            c=_jitter(rng,color,.10) if same_appearance else tuple(rng.random() for _ in range(3))
            choices.append((False,Detection(make_mask(qx,qy,r if j==0 else rng.randint(2,4),
                    shape if j==0 else rng.choice(("box","disk","diamond"))),c)))
        rng.shuffle(choices)
        f=tuple(pair_features(previous,current,c) for _,c in choices)
        correct=next((i for i,(same,_) in enumerate(choices) if same),None)
        out.append(Query(family,index,f,correct))
    return out


def datasets(split):
    return [q for family,seed in FAMILIES[split] for q in generate(family,seed)]


def canonical(obj):
    return json.dumps(obj,sort_keys=True,separators=(",",":"),allow_nan=False).encode()


def digest(obj):
    return hashlib.sha256(canonical(obj)).hexdigest()


def data_digest(queries):
    return digest([q.__dict__ for q in queries])


# All baselines use the same available evidence; tune their thresholds on the
# same calibration families. No weaker one-off comparator is selected later.
BASELINES: dict[str,Callable] = {
    "direct-mask-appearance": lambda f: .45*f[0]+.40*f[4]+.15*f[3],
    "predicted-mask-appearance": lambda f: .45*f[1]+.35*f[4]+.20*f[3],
    "motion-mask-appearance": lambda f: .35*f[2]+.25*f[1]+.30*f[4]+.10*f[3],
}


def decide(values,threshold,margin):
    if not values:
        return None
    if not all(math.isfinite(v) and 0<=v<=1 for v in values):
        raise ValueError("invalid association score")
    ranked=sorted(enumerate(values),key=lambda p:(-p[1],p[0]))
    best=ranked[0]
    if best[1]<threshold or len(ranked)>1 and best[1]-ranked[1][1]<=margin:
        return None
    return best[0]


def metrics(queries,scores,threshold,margin):
    good=bad=absent_false=abstain_present=abstain_absent=0
    for q,values in zip(queries,scores,strict=True):
        p=decide(values,threshold,margin)
        if p is None:
            abstain_present+=q.truth is not None
            abstain_absent+=q.truth is None
        elif p==q.truth: good+=1
        else:
            bad+=1
            absent_false+=q.truth is None
    return {"queries":len(queries),"correctProposal":good,"wrongProposal":bad,
            "absenceFalseProposal":absent_false,"abstainPresent":abstain_present,
            "abstainAbsent":abstain_absent,"precision":round(good/(good+bad),6) if good+bad else None}


def score(queries,rule):
    return [tuple(rule(f) for f in q.features) for q in queries]


def calibrate(queries,rule):
    values=score(queries,rule); choices=[]
    # Shared search budget. Exact ties always abstain, even at zero margin.
    for threshold in [i/50 for i in range(0,51)]+[1.01]:
        for margin in (0,.025,.05,.1,.15,.25):
            m=metrics(queries,values,threshold,margin)
            if m["wrongProposal"]==0:
                choices.append((-m["correctProposal"],threshold,margin,m))
    n,t,g,m=min(choices,key=lambda x:x[:3])
    return {"threshold":t,"margin":g,"calibration":m}


def qualify():
    train,cal,holdout=(datasets(s) for s in ("train","calibration","holdout"))
    family_sets=[set(q.family for q in rows) for rows in (train,cal,holdout)]
    if any(family_sets[i]&family_sets[j] for i in range(3) for j in range(i)):raise ValueError("family leakage")
    examples=[Example(f,i==q.truth,False) for q in train for i,f in enumerate(q.features)]
    means,scales,weights,bias=fit_logistic(examples,len(FEATURES),MODEL_SEED,EPOCHS)
    model={"means":means,"scales":scales,"weights":weights,"bias":bias,"featureNames":list(FEATURES)}
    rules={**BASELINES,"learned-temporal":lambda f:_model_score(model,f)}
    locked={name:calibrate(cal,rule) for name,rule in rules.items()}
    strongest=min(BASELINES,key=lambda name:(-locked[name]["calibration"]["correctProposal"],name))
    # Evaluate frozen choices exactly once. Holdout never changes weights or thresholds.
    arms={name:{**locked[name],"holdout":metrics(holdout,score(holdout,rule),
                        locked[name]["threshold"],locked[name]["margin"])} for name,rule in rules.items()}
    incumbent,learned=arms[strongest]["holdout"],arms["learned-temporal"]["holdout"]
    improvement=learned["wrongProposal"]==0 and learned["correctProposal"]>incumbent["correctProposal"]
    incumbent_qualified=incumbent["wrongProposal"]==0 and incumbent["correctProposal"]>0
    return {"schemaVersion":1,"kind":"lens.synthetic-temporal-association-qualification",
        "model":model,"training":{"seed":MODEL_SEED,"epochs":EPOCHS,"pairs":len(examples),
          "initialWeightSha256":digest({"weights":[0.0]*len(FEATURES),"bias":0.0}),
          "trainedWeightSha256":digest({"weights":weights,"bias":bias})},
        "splits":{name:{"families":list(FAMILIES[name]),"queries":len(rows),"sha256":data_digest(rows)}
                  for name,rows in zip(("train","calibration","holdout"),(train,cal,holdout),strict=True)},
        "arms":arms,"strongestCalibrationIncumbent":strongest,
        "learnedSyntheticImprovement":improvement,
        "decision":"candidate-offline-only" if improvement else ("retain-incumbent" if incumbent_qualified else "no-qualified-association-abstain"),
        "syntheticIncumbentQualified":incumbent_qualified,
        "nativeMlxQualified":False,"physicalIdentityVerified":False,"actionAuthorized":False,
        "productionActivationAuthorized":False}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    report=qualify()
    args.output.write_bytes(json.dumps(report,indent=2,sort_keys=True,allow_nan=False).encode()+b"\n")
    print(json.dumps({"decision":report["decision"],"training":report["training"],"splits":report["splits"],
                      "arms":{n:v["holdout"] for n,v in report["arms"].items()},
                      "strongest":report["strongestCalibrationIncumbent"],"reportSha256":hashlib.sha256(args.output.read_bytes()).hexdigest()},sort_keys=True))


if __name__=="__main__":
    main()

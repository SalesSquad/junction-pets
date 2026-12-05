#!/usr/bin/env python3
"""Retrospective weak-label replay. No new independent evaluation or admission."""
import argparse
import json
from pathlib import Path
import time
from train_repair_span_diagnostic import load_packet, enc, np, sparse_baseline, sha
from portfolio_hybrid_ranker import HybridRanker, fusion


def strict(rows, scores, provenance):
    groups = {}
    langs = {k:[0,0] for k in ('en','fi')}
    hits = []
    for r, s, p in zip(rows,scores,provenance,strict=True):
        top = np.flatnonzero(s == s.max())
        hit = int(len(top)==1 and int(top[0]) in r['gold'])
        groups.setdefault(r['cluster'],[]).append(hit)
        lang = 'fi' if p['id'].endswith('-1') else 'en'
        langs[lang][0] += hit; langs[lang][1] += 1
        hits.append(hit)
    return {'correct':sum(hits),'n':len(hits),'accuracy':float(np.mean(hits)),
            'familyMacro':float(np.mean([np.mean(v) for v in groups.values()])),
            'languages':langs,'ties':sum(int(len(np.flatnonzero(s==s.max()))>1) for s in scores)}


def run(a):
    started=time.monotonic()
    packet=load_packet(a.packet,a.packet_sha256)
    rows=packet['rows']; prov=packet['provenance']
    corpus=[text for r in rows['train'] for text in [r['source'],*r['options']]]
    rank=HybridRanker(corpus,a.model,a.model_sha256)
    channels={k:[rank.channels(r['source'],tuple(r['options'])) for r in v] for k,v in rows.items() if k!='train'}
    # Fixed grid; select on existing exposed development set only.
    candidates=[(i/4,j/4,(4-i-j)/4) for i in range(5) for j in range(5-i)]
    def evaluate(k,fn):
        return strict(rows[k],[fn(c) for c in channels[k]],prov[k])
    # Prefer char weight then word on exact dev tie, rather than consult test.
    chosen=max(candidates,key=lambda w:(evaluate('dev',lambda c:fusion(c,w))['correct'],w[0],w[1]))
    scorers={'char':lambda c:c[0],'word':lambda c:c[1],'encoder':lambda c:c[2],
             'fixedHybrid':lambda c:fusion(c,(.5,.25,.25)),
             'devSelected':lambda c:fusion(c,chosen)}
    report={'schema':'butler.portfolio-hybrid-retrospective/v1','packetSha256':a.packet_sha256,
            'modelSha256':a.model_sha256,'corpusSha256':sha(json.dumps(corpus,ensure_ascii=False,separators=(',',':')).encode()),
            'weights':chosen,'scores':{k:{n:evaluate(k,fn) for n,fn in scorers.items()} for k in ('dev','cal','test')},
            'productionEligible':False,'trainingAdmitted':False,'newTest':False,
            'elapsedSeconds':time.monotonic()-started}
    with a.out.open('x') as f:json.dump(report,f,indent=2,allow_nan=False);f.write('\n')
    print(json.dumps(report,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--packet',type=Path,required=True);p.add_argument('--packet-sha256',required=True)
    p.add_argument('--model',type=Path,required=True);p.add_argument('--model-sha256',required=True)
    p.add_argument('--out',type=Path,required=True);run(p.parse_args())

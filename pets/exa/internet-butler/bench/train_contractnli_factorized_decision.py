#!/usr/bin/env python3
"""Train separate evidence-presence and polarity heads on reviewed ContractNLI.

Uses the maintained benchmark archive/pin and its document splits.
See https://aclanthology.org/2021.findings-emnlp.164/ (CC BY 4.0, upstream TERMS).
"""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import random
import time

import numpy as np
from scipy import sparse
from scipy.special import softmax
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from compare_contractnli_oracle import base_metrics
from contractnli_selective import assess_decisive_cutoffs
from train_contractnli import (
    load, retrieve_data, train_retrievers, annotations, SEED, LABELS, OPTS,
    pack, score_all, load_model, metric, calfit, cluster_ci,
)
from train_contractnli_retrieval_transfer import prepare_char, fit_char, ranks, pin, MODEL_BLOBS


def rows_for(docs, labels, word, char, plan):
    rows=[]
    for d in docs:
        for h,a in annotations(d).items():
            if h not in labels or a['choice'] not in LABELS:
                continue
            r=ranks(d,h,word,char)[plan]
            first=d['_spans'][int(r[0])].strip()
            source='\n'.join(d['_spans'][int(i)] for i in sorted(r[:8])).strip()
            htext=labels[h]['hypothesis']
            if not first or not source or len(source)>24000:
                continue
            lex=d['_bm'][h]
            w=word[h].decision_function(d['_X']) if h in word else lex
            c=char[h].decision_function(d['_xc']) if h in char else w
            score=[]
            for values in (lex,w,c):
                picked=values[r[:8]]
                score += [float(picked[0]),float(picked.max()),float(picked.mean()),
                          float(picked.std()),float(picked.max()-np.median(values))]
            score += [len(first),len(source),len(lex)]
            rows.append({'source':source, 'first':first,
                         'question':'Does the evidence support the following statement: '+htext+'?',
                         'options':OPTS,'unknown':2,'gold':[LABELS.index(a['choice'])],
                         'cluster':d['_cluster'],'key':(d['id'],h),'hypothesis':h,'scores':score})
    return rows


def fold_contexts(docs,labels):
    groups=sorted({d['_cluster'] for d in docs['train']})
    random.Random(SEED).shuffle(groups)
    fold={g:i%3 for i,g in enumerate(groups)}
    training=[]
    for i in range(3):
        fit=[d for d in docs['train'] if fold[d['_cluster']]!=i]
        held=[d for d in docs['train'] if fold[d['_cluster']]==i]
        word=train_retrievers(fit,labels,SEED+i)
        char,_=fit_char(fit,labels)
        training+=rows_for(held,labels,word,char,'word_char')
        print(json.dumps({'phase':'out_of_fold','fold':i,'trainingContracts':len(fit),'heldContracts':len(held)}),flush=True)
    full_w=train_retrievers(docs['train'],labels,SEED)
    full_c,counts=fit_char(docs['train'],labels)
    return {'train':training,**{s:rows_for(docs[s],labels,full_w,full_c,'word_char')
            for s in ('dev','cal','test')}},counts


def make_vectors(rows):
    full=lambda r:r['question']+'\n'+r['source']
    focus=lambda r:r['question']+'\n'+r['first']
    vec_full=TfidfVectorizer(analyzer='char',ngram_range=(3,5),min_df=3,max_features=40000,
                              sublinear_tf=True,dtype=np.float32)
    vec_focus=TfidfVectorizer(ngram_range=(1,2),min_df=3,max_features=25000,
                               sublinear_tf=True,dtype=np.float32)
    vec_full.fit([full(r) for r in rows['train']])
    vec_focus.fit([focus(r) for r in rows['train']])
    scaler=StandardScaler().fit([r['scores'] for r in rows['train']])
    ids={h:i for i,h in enumerate(sorted(set(r['hypothesis'] for r in rows['train'])))}

    def maps(batch):
        xfull=vec_full.transform([full(r) for r in batch])
        xfocus=vec_focus.transform([focus(r) for r in batch])
        sc=sparse.csr_matrix(np.clip(scaler.transform([r['scores'] for r in batch]),-8,8))
        known=[(i,ids[r['hypothesis']]) for i,r in enumerate(batch) if r['hypothesis'] in ids]
        yy,xx=zip(*known) if known else ([],[])
        h=sparse.csr_matrix((np.ones(len(known)),(yy,xx)),shape=(len(batch),len(ids)))
        return sparse.hstack([xfull,xfocus,sc,h],format='csr',dtype=np.float64)
    return {k:maps(v) for k,v in rows.items()}


def gold(rows):
    return np.asarray([r['gold'][0] for r in rows])


def binary(x,y,C,weights=None):
    if set(y)!={0,1}:
        raise ValueError('missing binary training class')
    return LogisticRegression(C=C,solver='liblinear',max_iter=120,random_state=SEED).fit(x,y,sample_weight=weights)


def head(x,y,penalty,reg,hard):
    present=(y!=2).astype(int)
    # Hard unknown examples matter: emphasize those with strong top lexical and
    # relevance scores relative to their own document. No model or label from test.
    weights=np.where(present==0,penalty + (penalty-1.)*np.asarray(hard)*.25,1.)
    gate=binary(x,present,C=reg,weights=weights)
    polarity=binary(x[present==1],y[present==1],C=reg)
    def logits(mat):
        p=gate.predict_proba(mat)[:,1]
        q=polarity.predict_proba(mat)
        return np.log(np.maximum(1e-12,np.column_stack([p*q[:,0],p*q[:,1],1-p])))
    return logits


def bounded_metrics(z, rows, temperature=1., threshold=0.):
    return base_metrics(softmax(z/temperature,axis=1),rows,threshold)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--checkpoint',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    a=parser.parse_args()
    clock=time.monotonic()
    docs,labels,provenance=load(a.archive)
    retrieve_data(docs,labels)
    prepare_char(docs,labels)
    rows,counts=fold_contexts(docs,labels)
    for k,data in rows.items():
        if not data or len({r['key'] for r in data})!=len(data):
            raise ValueError('incomplete or duplicate split records')
    x=make_vectors(rows); y=gold(rows['train'])
    prev_pin=pin(a.checkpoint,MODEL_BLOBS['transfer'])
    prev,_=load_model(a.checkpoint,expected_sha256=prev_pin)
    incumbent={k:score_all(prev,pack(v)).reshape(-1,3) for k,v in rows.items() if k!='train'}
    flat=LogisticRegression(C=2,solver='lbfgs',max_iter=150,random_state=SEED).fit(x['train'],y)
    if list(flat.classes_)!=[0,1,2]:
        raise ValueError('missing multiclass baseline label')
    flat_dev=flat.decision_function(x['dev'])
    parameters=[(1.,.5),(1.,2.),(1.5,2.),(2.,2.)]
    dev_runs=[]
    picks=[]
    top=np.asarray([r['scores'][5] for r in rows['train']])
    hard=top>=np.quantile(top[y==2],.70)
    with ThreadPoolExecutor(max_workers=4) as pool:
        fits=list(pool.map(lambda spec:head(x['train'],y,*spec,hard),parameters))
    for (penalty,reg),f in zip(parameters,fits):
        local=f(x['dev'])
        for mix in (0.,.25,.5):
            # Dev-only blend of two separately trained models, never fitting on
            # incumbent outputs computed on the incumbent's own train split.
            m=bounded_metrics((1-mix)*local+mix*incumbent['dev'],rows['dev'])
            pk=(m['nll'],m['falseDecisiveOnUnknown'],penalty,reg,mix)
            picks.append((pk,f))
            dev_runs.append({'unknownWeight':penalty,'C':reg,'incumbentLogitMix':mix,
                             'devNll':m['nll'],'devAccuracy':m['accuracy'],
                             'devFalseDecisiveOnUnknown':m['falseDecisiveOnUnknown']})
    key,champion=min(picks,key=lambda v:v[0])
    _,_,penalty,reg,mix=key
    models={'incumbent':incumbent,'flat_sparse':{'dev':flat_dev,
             **{k:flat.decision_function(x[k]) for k in ('cal','test')}},
            'factorized':{k:(1-mix)*champion(x[k])+mix*incumbent[k] for k in ('dev','cal','test')}}
    out={}
    for name,p in models.items():
        temperature,cut=calfit(p['cal'],rows['cal'])
        out[name]={'testRaw':bounded_metrics(p['test'],rows['test'],temperature),
                   'testGated':bounded_metrics(p['test'],rows['test'],temperature,cut),
                   'calibration':{'temperature':temperature,'threshold':cut,
                                  'accepted':bounded_metrics(p['cal'],rows['cal'],temperature,cut)['accepted']}}
    paired=cluster_ci(softmax(models['factorized']['test'],axis=1),
                      softmax(models['incumbent']['test'],axis=1),rows['test'])
    receipt={'schema':'butler.factorized-contractnli-training/v1','activation':False,
        'source':'https://stanfordnlp.github.io/contract-nli/',
        'citation':'https://aclanthology.org/2021.findings-emnlp.164/',
        'dataset':provenance,'previousModelSha256':prev_pin,
        'trainingClassCounts':dict(Counter(LABELS[int(i)] for i in y)),
        'fullCharTrainingSpanLabels':dict(counts),
        'decisionCases':{k:len(v) for k,v in rows.items()},
        'selection':'dev NLL and false-decisive tie-break; threshold fit on cal only',
        'selected':{'unknownWeight':penalty,'C':reg,'incumbentLogitMix':mix},
        'devRuns':dev_runs,'models':out,'pairedAccuracy':paired,
        'perClassCalibration':assess_decisive_cutoffs(models['factorized'],rows),
        'elapsedSeconds':round(time.monotonic()-clock,3),
        'limitations':['historical English-NDA public benchmark, not an untouched holdout',
                       'shared train-only vocabulary; three document-cluster OOF relevance models for decision-training context',
                       'no production ranking, new runtime policy, or release claim']}
    a.out.mkdir(parents=True,exist_ok=False)
    (a.out/'receipt.json').write_text(json.dumps(receipt,sort_keys=True,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'selected':receipt['selected'],'models':out,'pairedAccuracy':paired},indent=2))


if __name__=='__main__':
    main()

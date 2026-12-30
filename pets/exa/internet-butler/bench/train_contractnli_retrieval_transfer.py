#!/usr/bin/env python3
"""Train additional ContractNLI span rankers and compare on the same held-out documents.

Source: Koreeda and Manning (2021), https://aclanthology.org/2021.findings-emnlp.164/
ContractNLI archive: CC BY 4.0, upstream TERMS, byte check in train_contractnli.
No external inference, no source text or predictions in the written report.
"""
import os
for key in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key]='1'

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import time
import numpy as np
from scipy import sparse
from scipy.special import softmax
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from train_contractnli import (
    load, retrieve_data, train_retrievers, annotations, SEED, LABELS, OPTS,
    pack, score_all, load_model, priors, metric, calfit, cluster_ci,
)

MODEL_BLOBS = {'scratch': 'd8f435bd72fc5c0101a0c87dc4ab31c38254cc92',
               'transfer': '22dba0cfa60739a347e5c7c3d9e68b02e20c2454'}
FUSIONS = ('word', 'word_char', 'word_char_query')
ALL = ('lexical',) + FUSIONS


def pin(path, expected):
    raw = path.read_bytes()
    blob = hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()
    if blob != expected:
        raise ValueError('unexpected incumbent checkpoint Git blob')
    return hashlib.sha256(raw).hexdigest()


def prepare_char(docs, labels):
    vectorizer = TfidfVectorizer(analyzer='char_wb', ngram_range=(3,5), min_df=3,
                                max_features=40000, sublinear_tf=True, dtype=np.float32)
    vectorizer.fit([span for doc in docs['train'] for span in doc['_spans'] if span.strip()])
    q = {k: vectorizer.transform([v['hypothesis']]) for k,v in labels.items()}
    for rows in docs.values():
        for doc in rows:
            mat = vectorizer.transform(doc['_spans'])
            doc['_xc'] = mat
            doc['_similar_char'] = {k:(mat @ v.T).toarray().ravel() for k,v in q.items()}


def fit_char(docs, labels):
    rng = np.random.default_rng(SEED+13)
    fitted, total = {}, Counter()
    for k in sorted(labels):
        batches, targets = [], []
        for doc in docs:
            a = annotations(doc).get(k)
            if not a:
                continue
            n = len(doc['_spans'])
            pos = sorted(set(a['spans']))
            if any(not 0 <= i < n for i in pos):
                raise ValueError('invalid annotated span')
            positive_text = {doc['_spans'][i].strip() for i in pos}
            pool = {i for i in range(n) if i not in pos and doc['_spans'][i].strip() not in positive_text}
            hard = []
            for name in ('_bm','_similar_char'):
                hard.extend([int(i) for i in np.argsort(-doc[name][k],kind='stable') if i in pool][:8])
            hard = sorted(set(hard))
            rest = sorted(pool-set(hard))
            idx = pos + hard + sorted(rng.choice(rest,min(6,len(rest)),replace=False).tolist())
            if idx:
                batches.append(doc['_xc'][idx])
                targets.extend([1]*len(pos) + [0]*(len(idx)-len(pos)))
        if batches and len(set(targets))==2:
            clf = LogisticRegression(C=2,solver='liblinear',max_iter=100,class_weight='balanced',random_state=SEED)
            fitted[k] = clf.fit(sparse.vstack(batches),targets)
            total['positive'] += sum(targets); total['negative'] += len(targets)-sum(targets)
    return fitted,total


def ranks(doc,k,word,char):
    n=len(doc['_spans'])
    order=lambda v: np.argsort(-v,kind='stable')
    lex=order(doc['_bm'][k])
    previous=order(word[k].decision_function(doc['_X'])) if k in word else lex
    learned_char=order(char[k].decision_function(doc['_xc'])) if k in char else previous
    char_query=order(doc['_similar_char'][k])
    def fuse(pairs):
        s=np.zeros(n)
        for weight,positions in pairs:
            s[positions]+=weight/(12+np.arange(n))
        return order(s)
    return {'lexical':lex,
            'word':fuse([(1,lex),(2,previous)]),
            'word_char':fuse([(1,lex),(2,previous),(2,learned_char)]),
            'word_char_query':fuse([(1,lex),(2,previous),(2,learned_char),(1,char_query)])}


def review(ds,labels,word,char,plans):
    out={m:[] for m in plans}
    for doc in ds:
        for k,a in annotations(doc).items():
            if k not in labels or a['choice'] not in LABELS:
                continue
            # This function gets no gold argument; rankings use only text and learned parameters.
            ordered=ranks(doc,k,word,char)
            gold=set(a['spans'])
            contexts={m: sorted(map(int,ordered[m][:8])) for m in plans}
            sources={m:'\n'.join(doc['_spans'][i] for i in ix).strip() for m,ix in contexts.items()}
            if any(not s or len(s)>24000 for s in sources.values()):
                continue
            for m in plans:
                i=int(ordered[m][0]); start,end=doc['spans'][i]
                citation_ok=0<=start<end<=len(doc['text']) and doc['text'][start:end]==doc['_spans'][i]
                ix=contexts[m]
                out[m].append({'source':sources[m],
                               'question':'Does the evidence support the following statement: '+labels[k]['hypothesis']+'?',
                               'options':OPTS,'unknown':2,'gold':[LABELS.index(a['choice'])],
                               'hypothesis':k,'cluster':doc['_cluster'],'key':(doc['id'],k),
                               'any8':bool(gold&set(ix)), 'top1':i in gold and citation_ok,
                               'recall8':len(gold&set(ix))/len(gold) if gold else None,
                               'citationOk':citation_ok})
    return out


def retrieval(rows):
    known=[r for r in rows if r['recall8'] is not None]
    return {'queries':len(rows),'knownQueries':len(known),
            'hitAt1':float(np.mean([r['top1'] for r in known])),
            'hitAt8':float(np.mean([r['any8'] for r in known])),
            'recallAt8':float(np.mean([r['recall8'] for r in known])),
            'sourceSpanOffsetMismatches':sum(not r['citationOk'] for r in rows)}


def paired_retrieval(left,right):
    if [r['key'] for r in left]!=[r['key'] for r in right]:
        raise ValueError('nonpaired retrieval queries')
    groups=defaultdict(list)
    for a,b in zip(left,right):
        if a['recall8'] is not None:
            groups[a['cluster']].append(float(a['top1'])-float(b['top1']))
    m=np.asarray([np.mean(v) for v in groups.values()])
    rng=np.random.default_rng(SEED)
    values=m[rng.integers(0,len(m),(2000,len(m)))].mean(axis=1)
    return {'clusters':len(m),'clusterMeanDelta':float(m.mean()),
            'clusterBootstrap95':np.quantile(values,[.025,.975]).tolist()}


def macro_f1(confusion):
    c=np.asarray(confusion)
    div=c.sum(0)+c.sum(1)
    return float(np.mean(2*np.diag(c)[div>0]/div[div>0]))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--checkpoint-dir',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    v=parser.parse_args()
    start=time.monotonic()
    docs,labels,prov=load(v.archive)
    retrieve_data(docs,labels)
    word=train_retrievers(docs['train'],labels,SEED)
    prepare_char(docs,labels)
    char,counts=fit_char(docs['train'],labels)
    dev=review(docs['dev'],labels,word,char,ALL)
    scores={m:retrieval(rows) for m,rows in dev.items()}
    # Choose improvement on dev before test scoring, prefer the existing word route in ties.
    selected=max(FUSIONS,key=lambda m:(scores[m]['hitAt1'],scores[m]['recallAt8'],-FUSIONS.index(m)))
    routes=tuple(dict.fromkeys(('lexical','word',selected)))
    cal=review(docs['cal'],labels,word,char,('word',selected) if selected!='word' else ('word',))
    test=review(docs['test'],labels,word,char,routes)
    reference=priors(review(docs['train'],labels,word,char,('word',))['word'])
    qtest=test['word'];qcal=cal['word']
    scores_for_prior=lambda rs: np.log(np.array([reference[r['hypothesis']] for r in rs]))
    preds={'hypothesis_prior':(scores_for_prior(qcal),scores_for_prior(qtest),qcal,qtest)}
    model_pins={}
    packed={}
    for arm, route in [('scratch','word'),('transfer','word'),('transfer',selected)]:
        nm=arm+'/'+route
        if nm in preds:continue
        model_path=v.checkpoint_dir/('contractnli-'+arm+'.json')
        model_pins[arm]=pin(model_path,MODEL_BLOBS[arm])
        p,_=load_model(model_path,expected_sha256=model_pins[arm])
        if route not in packed:
            packed[route]=(pack(cal[route]),pack(test[route]))
        cc,tt=packed[route]
        preds[nm]=(score_all(p,cc).reshape(-1,3),score_all(p,tt).reshape(-1,3),cal[route],test[route])
    decisions={};raw_pred={}
    for model,(calp,testp,cr,tr) in preds.items():
        if [r['key'] for r in tr]!=[r['key'] for r in qtest] or [r['key'] for r in cr]!=[r['key'] for r in qcal]:
            raise ValueError('nonpaired decision queries')
        temperature,threshold=calfit(calp,cr)
        ps=softmax(testp/temperature,axis=1)
        raw_pred[model]=ps
        base=metric(ps,tr,threshold=0)
        base['macroF1']=macro_f1(base['confusion'])
        known=[i for i,r in enumerate(tr) if r['recall8'] is not None]
        base['knownDecisionAndTop1GoldRate']=sum(int(ps[i].argmax())==tr[i]['gold'][0] and tr[i]['top1'] for i in known)/len(known)
        decisions[model]={'raw':base,'calibration':{'temperature':temperature,'threshold':threshold},
                          'selected':metric(ps,tr,threshold=threshold)}
    report={'schema':'butler.contractnli-retrieval-transfer/v1','source':'https://stanfordnlp.github.io/contract-nli/',
            'citation':'https://aclanthology.org/2021.findings-emnlp.164/','dataset':prov,
            'selection':'dev hit@1, then dev macro recall@8; independent cal for threshold; historical public test reused for paired comparison',
            'modelPins':model_pins,'learning':{'wordRankers':len(word),'charRankers':len(char),'charExamples':dict(counts)},
            'selected':selected,'retrievalDev':scores,'retrievalTest':{m:retrieval(rows) for m,rows in test.items()},
            'pairedRetrieval':paired_retrieval(test[selected],test['word']),
            'decisions':decisions,'pairedDecision':cluster_ci(raw_pred['transfer/'+selected],raw_pred['transfer/word'],qtest),
            'activation':False,'elapsedSeconds':round(time.monotonic()-start,3),
            'limitations':['English NDAs and 17 known hypotheses, not a new held-out release corpus.',
                           'Top-1 span relevance and document decision are separate. No runtime citation or product qualification.',
                           'Local internal comparators, not hosted frontier models or SWE-bench agents.']}
    v.out.mkdir(parents=True,exist_ok=False)
    (v.out/'receipt.json').write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n')
    print(json.dumps({k:report[k] for k in ('learning','selected','retrievalTest','pairedRetrieval','decisions')},indent=2))


if __name__=='__main__':
    main()

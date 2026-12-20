#!/usr/bin/env python3
"""Paired ContractNLI decision diagnosis with retrieved and annotator-assisted context."""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import time
import numpy as np
from scipy.special import softmax
from scipy.stats import beta
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from train_contractnli import (
    load, retrieve_data, train_retrievers, annotations, SEED, LABELS, OPTS,
    pack, score_all, load_model, make_rows, metric, calfit, cluster_ci,
)
from train_contractnli_retrieval_transfer import prepare_char, fit_char, ranks, pin, MODEL_BLOBS

MODES=('retrieved','annotator')
MIN_CAL_DECISIONS=100


def contexts(docs, labels, word, char, k=8):
    out={m:[] for m in MODES}
    for doc in docs:
        for h,a in annotations(doc).items():
            if h not in labels or a['choice'] not in LABELS:
                continue
            ranked=list(map(int,ranks(doc,h,word,char)['word_char']))
            normal=ranked[:k]
            gold=set(a['spans'])
            if gold:
                bounded=list(dict.fromkeys([i for i in ranked if i in gold]+ranked))[:len(normal)]
            else:
                bounded=normal
            # Unknown questions receive the same number of retrieved passages.
            # No oracle-answer flag, empty context or special markers are used.
            text=['\n'.join(doc['_spans'][i] for i in sorted(ids)).strip() for ids in (normal,bounded)]
            if any(not x or len(x)>24000 for x in text):
                continue
            for key,source in zip(MODES,text):
                out[key].append({'source':source,'question':'Does the evidence support the following statement: '+labels[h]['hypothesis']+'?',
                                 'options':OPTS,'unknown':2,'gold':[LABELS.index(a['choice'])],
                                 'cluster':doc['_cluster'],'key':(doc['id'],h),
                                 'hypothesisText':labels[h]['hypothesis'],'hadAnnotatedSpan':bool(gold)})
    return out


def docs_text(rows):
    return [r['question']+'\n'+r['source'] for r in rows]


def base_metrics(ps, rows, threshold):
    y=np.asarray([r['gold'][0] for r in rows])
    pick=ps.argmax(1)
    accepted=(pick!=2)&(ps.max(1)>=threshold)
    known=y!=2
    m=metric(ps,rows,threshold=threshold)
    m['knownCoverage']=float(accepted[known].mean()) if known.any() else None
    m['falseDecisiveOnUnknown']=int((accepted&~known).sum())
    return m


def choose_threshold(logits, rows):
    # Existing statistical gate, fit with retrieved calibration only.
    return calfit(logits,rows)


def consensus_report(calibrated, raw, cal_rows, test_rows):
    def flags(matrices, rows):
        probs=np.stack(list(matrices.values()))
        picks=probs.argmax(axis=2)
        pick=picks[0]
        all_same=(picks==pick).all(axis=0)&(pick!=2)
        y=np.asarray([r['gold'][0] for r in rows])
        return all_same, probs.max(axis=2).min(axis=0), pick==y, y!=2
    def aggregate(signals, threshold):
        agrees,confidence,correct,known=signals
        selected=agrees&(confidence>=threshold)
        n=int(selected.sum()); hits=int((selected&correct).sum())
        return {'answered':n,'correct':hits,'precision':hits/n if n else None,
                'coverage':n/len(known),'knownCoverage':float(selected[known].mean()),
                'falseDecisiveOnUnknown':int((selected&~known).sum())}
    cal_signals=flags(calibrated,cal_rows)
    test_signals=flags({n:r['retrieved'] for n,r in raw.items()},test_rows)
    grid=(0.,.6,.7,.8,.9,.95)
    cut=1.01
    for t in grid:
        cur=aggregate(cal_signals,t)
        n,errors=cur['answered'],cur['answered']-cur['correct']
        if n>=MIN_CAL_DECISIONS and errors<n and beta.ppf(1-.05/len(grid),errors+1,n-errors)<=.05:
            cut=t
            break
    return {'models':len(raw),'threshold':cut,'ungatedTest':aggregate(test_signals,0.),
            'gatedTest':aggregate(test_signals,cut),'calibration':aggregate(cal_signals,cut),
            'qualification':'diagnostic IID screen, not proof on independent document families'}


def pretrained_scorer(directory, model_pins):
    import onnxruntime as ort
    from tokenizers import Tokenizer
    expected=set(('model.onnx','tokenizer.json','config.json'))
    if set(model_pins)!=expected:
        raise ValueError('incomplete comparator pins')
    for f,h in model_pins.items():
        p=directory/f
        with p.open('rb') as stream:
            actual=hashlib.file_digest(stream,'sha256').hexdigest()
        if actual!=h:
            raise ValueError('pretrained comparator pin mismatch')
    config=json.loads((directory/'config.json').read_text())
    source_labels={v.lower():int(k) for k,v in config['id2label'].items()}
    if set(source_labels)!={'entailment','contradiction','neutral'}:
        raise ValueError('unexpected NLI label map')
    cols=[source_labels[k] for k in ('entailment','contradiction','neutral')]
    tok=Tokenizer.from_file(str(directory/'tokenizer.json'))
    pad=config.get('pad_token_id')
    pad_token=tok.id_to_token(pad) if type(pad) is int else None
    if pad_token is None: raise ValueError('missing comparator padding token')
    tok.enable_padding(pad_id=pad,pad_token=pad_token)
    tok.enable_truncation(max_length=256,strategy='only_first')
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=6
    opt.inter_op_num_threads=1
    model=ort.InferenceSession(str(directory/'model.onnx'),sess_options=opt,providers=['CPUExecutionProvider'])
    inputs={i.name for i in model.get_inputs()}
    if not {'input_ids','attention_mask'}<=inputs<= {'input_ids','attention_mask','token_type_ids'}:
        raise ValueError('unexpected comparator inputs')
    def score(rs):
        vectors=[]
        for i in range(0,len(rs),16):
            enc=tok.encode_batch([(r['source'],r['hypothesisText']) for r in rs[i:i+16]])
            fields={'input_ids':[e.ids for e in enc], 'attention_mask':[e.attention_mask for e in enc],
                    'token_type_ids':[e.type_ids for e in enc]}
            logits=model.run(None,{k:np.asarray(fields[k],dtype=np.int64) for k in inputs})[0]
            if logits.ndim!=2 or logits.shape[1]!=3 or not np.isfinite(logits).all():
                raise ValueError('invalid comparator logits')
            vectors.append(logits[:,cols])
        return np.concatenate(vectors)
    return score


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--checkpoints',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--pretrained',type=Path)
    parser.add_argument('--pretrained-pins',type=Path)
    a=parser.parse_args()
    if bool(a.pretrained)!=bool(a.pretrained_pins):
        raise ValueError('pretrained comparator requires both local files and pins')
    start=time.monotonic()
    docs,labels,provenance=load(a.archive)
    retrieve_data(docs,labels)
    # OOF contexts keep train decision examples from seeing their own relevance fit.
    train,word=make_rows(docs,labels)
    prepare_char(docs,labels)
    char,span_counts=fit_char(docs['train'],labels)
    cal=contexts(docs['cal'],labels,word,char)
    test=contexts(docs['test'],labels,word,char)
    for both in (cal,test):
        if [r['key'] for r in both['retrieved']] != [r['key'] for r in both['annotator']]:
            raise ValueError('unpaired evaluation')
    train_rows=train['train']
    vec=TfidfVectorizer(analyzer='char',ngram_range=(3,5),min_df=3,max_features=45000,
                         sublinear_tf=True,dtype=np.float32)
    xx=vec.fit_transform(docs_text(train_rows))
    y=np.asarray([r['gold'][0] for r in train_rows])
    clf=LogisticRegression(C=4,solver='lbfgs',max_iter=150,random_state=SEED).fit(xx,y)
    if list(clf.classes_)!=[0,1,2]: raise ValueError('missing classifier labels')
    file=a.checkpoints/'contractnli-transfer.json'
    incumbent_pin=pin(file,MODEL_BLOBS['transfer'])
    model,_=load_model(file,expected_sha256=incumbent_pin)
    models={'butler_transfer':lambda r:score_all(model,pack(r)).reshape(-1,3),
            'sparse_char':lambda r:clf.decision_function(vec.transform(docs_text(r)))}
    model_pins={'butler_transfer':incumbent_pin}
    if a.pretrained:
        model_pins['minilm_nli']=json.loads(a.pretrained_pins.read_text())
        models['minilm_nli']=pretrained_scorer(a.pretrained,model_pins['minilm_nli'])
    evals={}
    raw={}; calibrated={}
    for name,predict in models.items():
        c=predict(cal['retrieved'])
        t,cut=choose_threshold(c,cal['retrieved'])
        calibrated[name]=softmax(c/t,axis=1)
        raw[name]={}
        results={}
        calibration=base_metrics(softmax(c/t,axis=1),cal['retrieved'],cut)
        for mode in MODES:
            logits=predict(test[mode])
            p=softmax(logits/t,axis=1)
            raw[name][mode]=p
            results[mode]={'raw':base_metrics(p,test[mode],0),
                           'selective':base_metrics(p,test[mode],cut)}
        results['pairedAnnotatorMinusRetrieved']=cluster_ci(raw[name]['annotator'],raw[name]['retrieved'],test['retrieved'])
        results['retrievedCalibration']={'temperature':t,'threshold':cut,'observed':calibration}
        evals[name]=results
        print(json.dumps({'model':name,'results':results},separators=(',',':')),flush=True)
    holdout=test['retrieved']
    known_count=sum(r['gold'][0]!=2 for r in holdout)
    report={'schema':'butler.contractnli-paired-oracle-decision/v1',
            'source':'https://stanfordnlp.github.io/contract-nli/',
            'citation':'https://aclanthology.org/2021.findings-emnlp.164/','dataset':provenance,
            'knownQueries':known_count,'queries':len(holdout),
            'decisionTrainingRows':len(train_rows),'learnedCharSpanExamples':dict(span_counts),
            'modelPins':model_pins,'results':evals,'activation':False,
            'agreement':consensus_report(calibrated,raw,cal['retrieved'],test['retrieved']),
            'elapsedSeconds':round(time.monotonic()-start,3),
            'limitations':['Annotated context is a diagnostic counterfactual, not a deployable service.',
                           'Retrieved and annotated see the same passage budget; fixed hypotheses, historical public English NDAs.',
                           'Decision cutoff calibrated on retrieved dev partition only; no new blinded reviewer or frontier cloud arm.',
                           'MiniLM (when present) is a local reference using a 256-token limit, not a hosted frontier model.']}
    a.out.mkdir(parents=True,exist_ok=False)
    (a.out/'receipt.json').write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n')


if __name__=='__main__':
    main()

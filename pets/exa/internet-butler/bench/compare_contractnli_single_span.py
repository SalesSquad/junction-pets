#!/usr/bin/env python3
"""Secondary diagnostic: one supplied source span, retrieved vs annotated."""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'

import argparse
import json
from pathlib import Path
import numpy as np
from scipy.special import softmax

from compare_contractnli_oracle import contexts, base_metrics
from train_contractnli import load, retrieve_data, train_retrievers, SEED, pack, score_all, load_model, cluster_ci
from train_contractnli_retrieval_transfer import prepare_char, fit_char, pin, MODEL_BLOBS


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--checkpoint',type=Path,required=True)
    args=parser.parse_args()
    docs,labels,provenance=load(args.archive)
    retrieve_data(docs,labels)
    previous=train_retrievers(docs['train'],labels,SEED)
    prepare_char(docs,labels)
    addon,_=fit_char(docs['train'],labels)
    rows=contexts(docs['test'],labels,previous,addon,k=1)
    digest=pin(args.checkpoint,MODEL_BLOBS['transfer'])
    model,_=load_model(args.checkpoint,expected_sha256=digest)
    probs={}; results={}
    for mode,cases in rows.items():
        p=softmax(score_all(model,pack(cases)).reshape(-1,3),axis=1)
        probs[mode]=p
        results[mode]=base_metrics(p,cases,0.)
        known=np.asarray([r['gold'][0]!=2 for r in cases])
        labels_true=np.asarray([r['gold'][0] for r in cases])
        results[mode]['accuracyOnKnownOnly']=float((p.argmax(1)[known]==labels_true[known]).mean())
    print(json.dumps({'schema':'butler.single-span-oracle-diagnostic/v1','activation':False,
        'method':'secondary exploratory run, exactly one retrieved or annotated span and no gold signal for unknown',
        'checkpointSha256':digest,'dataset':provenance,'results':results,
        'paired':cluster_ci(probs['annotator'],probs['retrieved'],rows['retrieved'])},indent=2,sort_keys=True))


if __name__=='__main__':
    main()

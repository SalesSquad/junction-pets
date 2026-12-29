#!/usr/bin/env python3
"""Offline E5 vector export; uses label-free V3 input and local safetensors only."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time

# No HF network fallback, no remote model code, no pickle weights.
os.environ['HF_HUB_OFFLINE']='1'
os.environ['TRANSFORMERS_OFFLINE']='1'
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
os.environ['TOKENIZERS_PARALLELISM']='false'

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def require(ok,message):
    if not ok:
        raise ValueError(message)

def load_pinned(path,pin,limit):
    with path.open('rb') as f:
        raw=f.read(limit+1)
    require(len(raw)<=limit and hashlib.sha256(raw).hexdigest()==pin,'input digest or size')
    def unique(items):
        d={}
        for k,v in items:
            require(k not in d,'duplicate key')
            d[k]=v
        return d
    return json.loads(raw.decode('utf-8'),object_pairs_hook=unique)

def validate_inputs(packet):
    require(isinstance(packet,dict) and set(packet)=={
        'schema','manifestSha256','bodiesSha256','queries','passages'},'input fields')
    require(packet['schema']=='butler.retrieval-v3-inputs/v1','input schema')
    for key in ('manifestSha256','bodiesSha256'):
        require(isinstance(packet[key],str) and re.fullmatch(r'[a-f0-9]{64}',packet[key]),'source pin')
    for key in ('queries','passages'):
        rows=packet[key]
        require(isinstance(rows,dict) and 1<=len(rows)<=1024,'input count')
        require(all(isinstance(k,str) and 0<len(k)<=512 and isinstance(v,str) and
                    0<len(v.encode('utf-8'))<=24000 for k,v in rows.items()),'input row')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--inputs',type=Path,required=True)
    p.add_argument('--inputs-sha256',required=True)
    p.add_argument('--model-dir',type=Path,required=True)
    p.add_argument('--model-revision',required=True)
    p.add_argument('--weights-sha256',required=True)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    require(bool(re.fullmatch(r'[a-f0-9]{40}',a.model_revision)),'model revision')
    data=load_pinned(a.inputs,a.inputs_sha256,8*1024*1024)
    validate_inputs(data)
    files=('model.safetensors','config.json','tokenizer.json','tokenizer_config.json',
           'special_tokens_map.json','sentencepiece.bpe.model')
    pins={name:digest(a.model_dir/name) for name in files}
    require(pins['model.safetensors']==a.weights_sha256,'model weights digest')
    import torch
    import transformers
    from transformers import AutoModel,AutoTokenizer
    from torch.nn.functional import normalize
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    device='cpu'
    start=time.monotonic()
    tokenizer=AutoTokenizer.from_pretrained(str(a.model_dir),local_files_only=True,trust_remote_code=False,use_fast=True)
    model=AutoModel.from_pretrained(str(a.model_dir),local_files_only=True,trust_remote_code=False,use_safetensors=True).to(device).eval()
    space={'model':'intfloat/multilingual-e5-small','revision':a.model_revision,
           'files':pins,'queryPrefix':'query: ','passagePrefix':'passage: ',
           'pooling':'attention-mask mean then L2 normalize','maxTokens':512,
           'runtime':{'torch':torch.__version__,'transformers':transformers.__version__,'device':device}}
    truncation={}
    def encode(rows,prefix):
        ids=list(rows)
        texts=[prefix+rows[k] for k in ids]
        truncation[prefix]=sum(len(x)>512 for x in tokenizer(texts,truncation=False,verbose=False)['input_ids'])
        result={}
        with torch.inference_mode():
            for i in range(0,len(ids),8):
                batch=tokenizer(texts[i:i+8],max_length=512,padding=True,truncation=True,return_tensors='pt')
                hidden=model(**batch).last_hidden_state
                mask=batch['attention_mask'].unsqueeze(-1).bool()
                pooled=hidden.masked_fill(~mask,0.).sum(dim=1)/mask.sum(dim=1)
                vec=normalize(pooled,p=2,dim=1)
                require(vec.shape[1]==384 and bool(torch.isfinite(vec).all()),'invalid embedding')
                result.update(zip(ids[i:i+8],vec.tolist(),strict=True))
        return result
    packet={'schema':'butler.retrieval-v3-vectors/v1',
            'manifestSha256':data['manifestSha256'],'bodiesSha256':data['bodiesSha256'],
            'model':space['model']+'@'+a.model_revision,
            'embeddingSpaceSha256':hashlib.sha256(json.dumps(space,sort_keys=True,separators=(',',':')).encode()).hexdigest(),
            'queries':encode(data['queries'],'query: '),'passages':encode(data['passages'],'passage: ')}
    require(pins=={name:digest(a.model_dir/name) for name in files},'model snapshot changed')
    with a.out.open('x',encoding='utf-8') as f:
        json.dump(packet,f,ensure_ascii=False,allow_nan=False,separators=(',',':'))
        f.write('\n')
    print(json.dumps({'space':space,'embeddingSpaceSha256':packet['embeddingSpaceSha256'],
                      'inputsSha256':a.inputs_sha256,'vectorsSha256':digest(a.out),
                      'queryCount':len(packet['queries']),'passageCount':len(packet['passages']),
                      'truncation':truncation,'elapsedSeconds':time.monotonic()-start},indent=2,allow_nan=False))

if __name__=='__main__':
    main()

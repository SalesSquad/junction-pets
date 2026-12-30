"""Benchmark-only native parity for Butler E5 head. No provider or approval."""
import hashlib
import os
from pathlib import Path
import struct
import subprocess
import tempfile

import numpy as np
import core_e5_experiment as e

LABELS = (*e.GOLD, 'abstain')
MAX_BYTES = 64 * 1024 * 1024


def native_replay(binary, expected_sha, head, threshold, cases):
    """cases: bounded feature groups, or caller's existing exact advisory verdict.
    Caller must independently admit owner evidence and model before invocation.
    All native output must agree with the original Python head, or the run fails.
    """
    e.need(e.digest(expected_sha), 'native binary pin required')
    fd = os.open(binary, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        raw = f.read(16 * 1024 * 1024 + 1)
    e.need(len(raw) <= 16 * 1024 * 1024 and e.sha(raw) == expected_sha, 'native binary identity')
    e.need(threshold in (.5,.7) and isinstance(cases,list) and 1 <= len(cases) <= 1024, 'native batch bounds')
    w,b = np.asarray(head['coef'], dtype=np.float64),np.asarray(head['bias'],dtype=np.float64)
    e.need(w.shape == (3,1537) and b.shape == (3,) and np.isfinite(w).all() and np.isfinite(b).all() and np.abs(w).max() <= 1e8 and np.abs(b).max() <= 1e8,'native head shape')
    wire = bytearray(b'BUTCORE1'+struct.pack('>d',threshold)+w.astype('>f8').tobytes()+b.astype('>f8').tobytes()+struct.pack('>I',len(cases)))
    reference=[]; expected=[]; exact=0; span_count=0
    for case in cases:
        if isinstance(case,str):
            e.need(case in LABELS, 'invalid exact advisory verdict')
            wire.append(1+LABELS.index(case)); expected.append(case);reference.append([]);exact+=1
            continue
        e.need(isinstance(case,list) and len(case)<=8,'passage bounds')
        wire.extend(b'\0'+struct.pack('>I',len(case))); ps=[]
        for x in case:
            x=np.asarray(x,dtype=np.float64)
            e.need(x.shape==(1537,) and np.isfinite(x).all() and np.abs(x).max()<=1e8,'native feature contract')
            e.need(len(wire)+x.nbytes<=MAX_BYTES,'native wire budget')
            wire.extend(x.astype('>f8').tobytes()); ps.append(e.probabilities(head,x));span_count+=1
        reference.append(ps);expected.append(e.reduce_spans(ps,threshold))
    with tempfile.TemporaryDirectory(prefix='butler-native-') as d:
        path=Path(d)/'runner';path.write_bytes(raw);path.chmod(0o700)
        result=subprocess.run([str(path)],input=wire,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,check=True,cwd=d,env={'LANG':'C'})
    out=result.stdout; e.need(out[:12]==b'BUTRES01'+struct.pack('>I',len(cases)),'native response header')
    cursor=12; delta=0.; labels=[]
    for i,ps in enumerate(reference):
        e.need(cursor+3+24*len(ps)<=len(out),'truncated native response')
        label,withheld,k=out[cursor:cursor+3];cursor+=3
        e.need(label<len(LABELS) and withheld==1 and k==len(ps),'native response contract')
        labels.append(LABELS[label]);e.need(labels[-1]==expected[i],'native verdict mismatch')
        for p in ps:
            q=np.array(struct.unpack_from('>3d',out,cursor));cursor+=24
            e.need(np.isfinite(q).all() and (q>=0).all() and (q<=1).all() and abs(q.sum()-1)<1e-6,'native probabilities')
            delta=max(delta,float(np.max(np.abs(q-p))))
    e.need(cursor==len(out) and delta<=1e-10,'native numeric mismatch')
    return {'schema':'butler.core-native-parity/v1','binarySha256':expected_sha,'cases':len(cases),'exactAdvisoryCases':exact,'semanticCases':len(cases)-exact,'spanScores':span_count,'probabilityComparisons':span_count*3,'maxProbabilityDelta':delta,'labels':labels,'withheld':len(cases),'accepted':0,'falseAccepted':0,'productionEligible':False,'activation':False,'inputSha256':hashlib.sha256(wire).hexdigest(),'outputSha256':hashlib.sha256(out).hexdigest()}

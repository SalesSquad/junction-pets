import copy
import json
from pathlib import Path
import tempfile
import unittest
import numpy as np
import core_e5_experiment as e


def pin(s): return e.sha(s.encode())

def sample(split, n=4):
    rows=[]
    for i, gold in enumerate(e.GOLD[:n]):
        tags=['supported','refuted'] if gold=='conflict' else [] if gold=='unknown' else [gold]
        if split=='train' and gold=='unknown': tags=['unknown']
        ps=[{'text':f'{split} passage {i} {j}', 'sourceSha256':pin(f'{split}/source/{i}/{j}'), 'rightsEvidenceSha256':pin('rights'), **({'gold':tag} if split=='train' else {})} for j,tag in enumerate(tags)]
        rows.append({'id':f'{split}-{i}','family':f'{split}-family','claim':f'{split} claim {i}','gold':gold,'templateGroupSha256':pin(f'{split}/template/{i}'),'reviewReceiptSha256':pin(f'{split}/review/{i}'),'passages':ps})
    return {'schema':'butler.e5-core-cases/v1','split':split,'labelKind':'synthetic_fixture','productionEligible':False,'rows':rows}

def spec(split): return {'families':[split+'-family'],'labelKind':'synthetic_fixture','sha256':pin(split)}

def protocol(): return {'schema':'butler.e5-core-protocol/v1','researchFitAuthorized':True,'productionEligible':False,'rightsEvidenceSha256':pin('rights'),'reviewEvidenceSha256':pin('reviews'),'splits':{s:spec(s) for s in ('train','dev','test')}}

class Core(unittest.TestCase):
    def test_protocol(self):
        e.protocol(protocol())
        for change in (lambda p:p.update(researchFitAuthorized=False),lambda p:p.update(productionEligible=True),lambda p:p['splits']['test'].update(families=['dev-family']),lambda p:p['splits']['test'].update(sha256=pin('train'))):
            p=protocol();change(p)
            with self.assertRaises(ValueError):e.protocol(p)
    def test_corpus_and_disjoint(self):
        tr,ti=e.corpus(sample('train'),'train',spec('train')); dv,di=e.corpus(sample('dev'),'dev',spec('dev'))
        self.assertEqual(len(tr),4);e.disjoint(ti,di)
        for k in ti:
            broken=copy.deepcopy(di);broken[k]=ti[k]
            with self.assertRaises(ValueError):e.disjoint(ti,broken)
    def test_invalid_gold_and_heldout_labels(self):
        for change in (lambda p:p['rows'][0].update(gold='unknown'),lambda p:p['rows'][0]['passages'][0].update(gold='conflict'),lambda p:p['rows'][1].update(reviewReceiptSha256=p['rows'][0]['reviewReceiptSha256']),lambda p:p['rows'][0]['passages'].append(p['rows'][0]['passages'][0])):
            p=sample('train');change(p)
            with self.assertRaises(ValueError):e.corpus(p,'train',spec('train'))
        p=sample('test');p['rows'][0]['passages'][0]['gold']='supported'
        with self.assertRaises(ValueError):e.corpus(p,'test',spec('test'))
    def test_artifact_pin(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'data.json';p.write_bytes(b'{"a":1}');self.assertEqual(e.pinned(p,e.sha(p.read_bytes())),{'a':1})
            with self.assertRaises(ValueError):e.pinned(p,pin('wrong'))
            p.write_bytes(b'{"a":1,"a":2}')
            with self.assertRaises(ValueError):e.pinned(p,e.sha(p.read_bytes()))
    def test_features(self):
        q=np.eye(e.DIM)[0];p=np.eye(e.DIM)[1];self.assertEqual(e.features(q,p).shape,(1537,));self.assertEqual(e.features(q,p)[-1],0)
        for bad in (q[:2],q*2,q*np.nan):
            with self.assertRaises(ValueError):e.features(q,bad)
    def test_aggregate(self):
        a=[.9,.05,.05];b=[.05,.9,.05];u=[.05,.05,.9];tie=[.5,.5,0.]
        for x,y in (([a],'supported'),([b],'refuted'),([a,b],'conflict'),([b,a],'conflict'),([u],'unknown'),([], 'unknown'),([tie],'unknown'),([a,u],'supported')):
            self.assertEqual(e.reduce_spans(x,.5),y)
        for p in ([1.,1.,0.],[-.1,.1,1.],[np.nan,0.,1.]):
            with self.assertRaises(ValueError):e.reduce_spans([p],.5)
    def test_train_dev_lock_and_unseen_synthetic_vectors(self):
        # Artificial unit vectors with separable class directions; not E5 inference.
        basis=np.eye(e.DIM);rng=np.random.default_rng(16)
        def make(split,n):
            rows=[];xs=[]
            for i in range(n):
                gold=e.GOLD[i%4];tags=['supported','refuted'] if gold=='conflict' else [gold]
                q=basis[0]+rng.normal(0,.002,e.DIM);q/=np.linalg.norm(q)
                ps=[]
                for t in tags:
                    p=basis[1+e.SPAN.index(t)]+rng.normal(0,.002,e.DIM);p/=np.linalg.norm(p);ps.append(e.features(q,p))
                rows.append({'gold':gold,'family':f'{split}-{i//4}','passages':[{'gold':t} for t in tags]});xs.append(ps)
            return rows,xs
        train,tx=make('train',48);dev,dx=make('dev',24);test,ex=make('test',32)
        h,t,rs,i=e.select(dev,dx,train,tx);self.assertEqual(len(rs),4);self.assertEqual(rs[i]['correct'],24)
        locked=json.loads(e.canonical(h));r=e.metrics(test,e.head_predictions(locked,t,ex));self.assertEqual(r['correct'],32);self.assertEqual(r['accepted'],0);self.assertEqual(r['withheld'],32)
    def test_metrics_and_bad_head(self):
        rows=[{'gold':k} for k in e.GOLD];r=e.metrics(rows,['supported','supported','refuted','error'])
        self.assertEqual((r['correct'],r['rawFalseSupport'],r['rawKnownOnUnknownConflict'],r['errors'],r['withheld'],r['falseAccepted']),(1,1,1,1,4,0))
        with self.assertRaises(ValueError):e.metrics(rows,['supported'])
        with self.assertRaises(ValueError):e.probabilities({'coef':[[1]],'bias':[0]},np.zeros(1537))
    def test_baseline_matched_and_errors(self):
        class Stub:
            def prepare_source(self,w,s):return s
            def score_prepared(self,w,p,s,q,o):
                self.assertion=(p==s and len(o)==4 and 'assertion:' in q)
                return np.array([3.,2.,1.,0.]) if s!='No evidence supplied.' else np.array([np.nan]*4)
        rows=sample('test')['rows'];stub=Stub();self.assertEqual(e.baseline_predictions(rows,stub,None),['supported','supported','supported','error']);self.assertTrue(stub.assertion)

if __name__=='__main__':unittest.main()

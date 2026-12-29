import copy
import json
from pathlib import Path
import tempfile
import unittest
import numpy as np
from semantic_retrieval_v2 import (sha, pinned_json, split_body, fresh_set, variants,
    hard_rows, Sparse, target_result, retrieval, selective, calibrate, MISSING, enc)


def fixture():
    body='Alku äiti. End of first sentence.\n\n- Test passed.\n- No deploy.'
    raw=body.encode();anchor=b'Test passed';a=raw.index(anchor);b=a+len(anchor)
    source={'repo':'SalesSquad/example','pr':2,'head':'a'*40,'body_sha256':sha(raw),'body_bytes':len(raw),
            'queries':[{'id':'q-en','language':'en','claim':'Which test passed?','start':a,'end':b,'sha256':sha(anchor)}]}
    return [source],{'SalesSquad/example#2':{'head':'a'*40,'body':body}}


class SemanticRetrievalTests(unittest.TestCase):
    def test_complete_utf8_span_coverage(self):
        raw='  Äiti. Next item.\n\n - Tulos läpäisty.  '.encode();parts=split_body(raw,'family');end=0
        for x in parts:
            self.assertFalse(raw[end:x['start']].decode().strip())
            self.assertEqual(raw[x['start']:x['end']].decode(),x['text'])
            self.assertEqual(sha(raw[x['start']:x['end']]),x['sha256'])
            end=x['end']
        self.assertFalse(raw[end:].decode().strip())
        with self.assertRaises(ValueError):split_body(b'  ','family')
        with self.assertRaises(UnicodeError):split_body(b'\xff','family')

    def test_fresh_binding(self):
        m,b=fixture();s=fresh_set(m,b,{'other'});q=s['queries'][0]
        self.assertEqual([x['text'] for x in s['pool'] if x['id']==q['target']],['- Test passed.'])
        for mutate in ('head','bytes','digest','span','family','duplicate','crossing'):
            m,b=fixture();old=set()
            if mutate=='head':b['SalesSquad/example#2']['head']='b'*40
            if mutate=='bytes':m[0]['body_bytes']+=1
            if mutate=='digest':b['SalesSquad/example#2']['body']+='!'
            if mutate=='span':m[0]['queries'][0]['sha256']='0'*64
            if mutate=='family':old.add('example')
            if mutate=='duplicate':m[0]['queries'].append(copy.deepcopy(m[0]['queries'][0]))
            if mutate=='crossing':
                raw=b['SalesSquad/example#2']['body'].encode();m[0]['queries'][0].update(start=0,end=len(raw),sha256=sha(raw))
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):fresh_set(m,b,old)

    def test_pinned_input(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'data.json';p.write_bytes(b'{"a":1,"a":2}')
            with self.assertRaisesRegex(ValueError,'duplicate'):pinned_json(p,sha(p.read_bytes()),100)
            p.write_text('{"a":1}')
            with self.assertRaises(ValueError):pinned_json(p,'0'*64,100)
            with self.assertRaises(ValueError):pinned_json(p,sha(p.read_bytes()),3)
            self.assertEqual(pinned_json(p,sha(p.read_bytes()),100),{'a':1})

    def dataset(self):
        pool=[];queries=[]
        for i in range(5):
            f=f'family-{i}';parts=split_body(f'Test {i} passed. Other item {i}.'.encode(),f);pool+=parts
            queries.append({'id':f,'family':f,'language':'en','claim':f'Test {i} passed?','target':parts[0]['id']})
        return {'pool':pool,'queries':queries}

    def test_hard_negatives_and_missing(self):
        d=self.dataset();s=Sparse(d);rows=hard_rows(d,s,42)
        self.assertEqual(len(rows),10);enc.pack(rows)
        for (q,absent,pool),r in zip(variants(d),rows,strict=True):
            texts={x['id']:x['text'] for x in pool}
            self.assertEqual(r['options'][r['unknown']],MISSING)
            self.assertTrue(all(x in texts.values() or x==MISSING for x in r['options']))
            self.assertEqual(r['options'][r['gold'][0]],MISSING if absent else texts[q['target']])
            if absent:self.assertFalse(any(x['family']==q['family'] for x in pool))
            else:self.assertEqual(len(r['options']),8)
        self.assertEqual(rows,hard_rows(d,s,42))

    def test_ties_and_rank_metrics(self):
        d=self.dataset();q,_,p=next(variants(d));a=np.zeros(len(p));a[0]=1;a[1]=1
        r=target_result(q,False,p,a,.9,True);self.assertEqual(r['rank'],2);self.assertFalse(r['correct']);self.assertFalse(r['eligible'])
        a[1]=0;r=target_result(q,False,p,a,.9,True);self.assertTrue(r['correct']);self.assertEqual(r['rank'],1)
        rest=[x for x in p if x['family']!=q['family']];u=target_result(q,True,rest,np.arange(len(rest)),.9,True)
        self.assertIsNone(u['rank']);self.assertFalse(u['correct']);self.assertEqual(retrieval([r,u])['hit1'],1)
        for z in ([0],np.full(len(p),np.nan)):
            with self.assertRaises(ValueError):target_result(q,False,p,z,.9,True)
        with self.assertRaises(ValueError):target_result(q,True,p,a,.9,True)

    def test_grouped_risk_never_counts_repeated_rows_as_families(self):
        good={'family':'a','language':'en','absent':False,'rank':1,'correct':True,'confidence':1.,'eligible':True}
        rows=[good]*1000+[{**good,'family':'b'}]*1000
        r=selective(rows,.5,.05/9);self.assertEqual(r['acceptedFamilies'],2);self.assertGreater(r['familyRiskUpper'],.9)
        self.assertEqual(calibrate(rows)['threshold'],1.01);self.assertFalse(calibrate(rows)['qualified'])
        wrong={**good,'absent':True,'rank':None,'correct':False}
        r=selective(rows+[wrong],.5,.05/9);self.assertEqual(r['errorFamilies'],1);self.assertEqual(r['withheldAccepted'],1)

if __name__=='__main__':unittest.main()

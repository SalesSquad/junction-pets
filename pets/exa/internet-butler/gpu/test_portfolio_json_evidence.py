"""Independent exact-scalar and citation-boundary regressions (research only)."""
import json
import random
import unittest
from concurrent.futures import ProcessPoolExecutor
import os
from portfolio_grounding import Scope, sha
from portfolio_json_evidence import FieldBinding, StructuredEvidence, scalar_offsets


def scope(field='x', tenant='owner', revision='a'*40):
    return Scope(tenant, 'repo', revision, field, 'reviewed_json', 'literal')


def make(raw, fields):
    pin=sha(raw)
    return StructuredEvidence({('owner',pin):raw}, [FieldBinding(s,pin,p) for s,p in fields])


def check_result(idx, raw, s, claim, expected):
    result=idx.evaluate(s,claim)
    assert result['verdict']==expected, result
    assert result['productionEligible'] is False and result['advisoryOnly'] is True
    if expected in ('supported','contradicted'):
        assert len(result['citations'])==1
        source,lo,hi,pin=result['citations'][0]
        assert source==sha(raw) and 0<=lo<hi<=len(raw) and pin==sha(raw[lo:hi])
        return json.loads(raw[lo:hi])
    assert not result['citations']


def differential(seed):
    rng=random.Random(seed)
    total=0
    for i in range(500):
        value=rng.choice([rng.randrange(-100000,100000), bool(i%2), f'ä📘\\\n" {seed}-{i}'])
        decoy=f'decoy-{i}'
        obj={'📘':[{ 'x':decoy}, {'x':value,'0':i}], '1':{'x':decoy}, 'missing':None,'decimal':1.25}
        raw=json.dumps(obj,ensure_ascii=bool(i%2),indent=i%3).encode()
        # Independent native JSON decoder and explicit tree traversal, not offset parser.
        expected={}
        def walk(v,p=()):
            if isinstance(v,dict):
                for k,x in v.items():walk(x,p+(k,))
            elif isinstance(v,list):
                for k,x in enumerate(v):walk(x,p+(k,))
            elif type(v) in (str,int,bool):expected[p]=v
        walk(json.loads(raw))
        got=scalar_offsets(raw)
        assert set(got)==set(expected)
        for p,(v,lo,hi) in got.items():
            decoded=json.loads(raw[lo:hi]); gold=expected[p]
            assert type(v) is type(gold) and type(decoded) is type(gold) and v==decoded==gold
        s=scope();idx=make(raw,[(s,('📘',1,'x'))])
        decoded=check_result(idx,raw,s,value,'supported')
        assert type(decoded) is type(value) and decoded==value
        check_result(idx,raw,s,decoy,'contradicted')
        check_result(idx,raw,scope(tenant='other'),value,'unknown')
        check_result(idx,raw,scope(revision='b'*40),value,'unknown')
        total+=4
    return {'pid':os.getpid(),'seed':seed,'documents':500,'verdicts':total}


class StructuredBoundaries(unittest.TestCase):
    def test_long_escaped_claim_abstains(self):
        s=scope();raw=b'{"x":1}';idx=make(raw,[(s,('x',))])
        for claim in ('\x00'*1100,'\n'*4000):
            self.assertEqual(idx.evaluate(s,claim)['verdict'],'abstain')
    def test_oversized_raw_span_only_invalidates_own_scope(self):
        # U+0800 is escaped in the input, but its canonical text is within 6000 chars.
        raw=json.dumps({'x':'\u0800'*4500,'y':1},ensure_ascii=True).encode()
        s,t=scope(),scope('y');idx=make(raw,[(s,('x',)),(t,('y',))])
        self.assertEqual(idx.evaluate(s,'\u0800'*4500)['verdict'],'unknown')
        self.assertEqual(idx.evaluate(t,1)['verdict'],'supported')
        conflict=make(raw,[(s,('x',)),(s,('y',))])
        self.assertEqual(conflict.evaluate(s,1)['verdict'],'unknown')
    def test_invalid_inputs_refused(self):
        for raw in (b'{"x":1,"\\u0078":2}',b'{"x":1} {}',b'{"x":NaN}',b'{"x":01}',b'{"x":"\\ud800"}',b'{"x":1,}',b'['*26+b'1'+b']'*26,b'{"x":"\xff"}'):
            with self.subTest(raw=raw),self.assertRaises(ValueError):scalar_offsets(raw)
    def test_types_conflict_missing_and_duplicate(self):
        s=scope();raw=b'{"x":true,"y":1,"z":null}';idx=make(raw,[(s,('x',))])
        self.assertEqual(idx.evaluate(s,True)['verdict'],'supported')
        self.assertEqual(idx.evaluate(s,1)['verdict'],'contradicted')
        for field in ('y','z','missing'):
            idx=make(raw,[(s,('x',)),(s,(field,))])
            self.assertEqual(idx.evaluate(s,True)['verdict'],'unknown')
        with self.assertRaises(ValueError):make(raw,[(s,('x',)),(s,('x',))])
        with self.assertRaises(ValueError):StructuredEvidence({('owner','0'*64):raw},[FieldBinding(s,'0'*64,('x',))])
    def test_boundaries_and_budget(self):
        s=scope(); raw=b'{"x":9007199254740991,"y":9007199254740992}'
        idx=make(raw,[(s,('x',)),(scope('y'),('y',))])
        self.assertEqual(idx.evaluate(s,9007199254740991)['verdict'],'supported')
        self.assertEqual(idx.evaluate(s,9007199254740992)['verdict'],'abstain')
        self.assertEqual(idx.evaluate(scope('y'),1)['verdict'],'unknown')
        raw=json.dumps({'x':list(range(257))}).encode();idx=make(raw,[(s,('x',i)) for i in range(257)])
        self.assertEqual(idx.evaluate(s,1)['verdict'],'abstain')


if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(StructuredBoundaries)
    if not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful():raise SystemExit(1)
    with ProcessPoolExecutor(max_workers=12) as pool:
        rows=list(pool.map(differential,range(1801,1813)))
    print(json.dumps({'workers':rows,'documents':sum(r['documents'] for r in rows),'verdicts':sum(r['verdicts'] for r in rows)},sort_keys=True))

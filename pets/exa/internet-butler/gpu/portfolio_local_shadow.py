"""Opt-in local diagnostic bridge for the existing RAG and recipient verifier.

Only previously verified exact byte spans enter the original typed encoder.
The model never supplies source authority, substitutes for missing evidence,
or inherits reviewed calibration. No provider, storage or work dispatch.
"""
import json
from collections import defaultdict
from portfolio_grounding import sha
from portfolio_json_evidence import canonical
from portfolio_decision_verifier import claim_digest, exact_citations, KNOWN
from typed_shadow import EncoderBackend, analyze, digest, SCHEMA


def local_proposals(context, claims, advice, documents, model_path, model_sha):
    groups = defaultdict(list)
    rows = []
    for i, (claim, exact) in enumerate(zip(claims, advice['claims'], strict=True)):
        if claim['id'] != exact['id']:
            raise ValueError('claim identity mismatch')
        row = {'id': claim['id'], 'claimSha256': None,
               'status': 'source_held', 'prediction': None, 'withheld': True}
        rows.append(row)
        if exact['verdict'] not in KNOWN:
            continue
        row['claimSha256'] = claim_digest(context, claim)
        citations = exact['citations']
        if exact_citations(citations) is None:
            raise ValueError('exact source citations required')
        # Use the same byte-addressed spans as the recipient, not the oracle verdict.
        values = []
        for source, start, end, span in citations:
            raw = documents.get((context['tenant'], source))
            if not isinstance(raw, bytes) or sha(raw) != source or end > len(raw) or sha(raw[start:end]) != span:
                raise ValueError('shadow citation bytes mismatch')
            values.append(json.loads(raw[start:end].decode('utf-8')))
        scope = claim['scope']
        source = json.dumps({'field': scope.field, 'kind': scope.kind, 'unit': scope.unit,
                             'observedValues': values}, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
        instruction = ('Does the exact observed field value support the asserted JSON scalar '+canonical(claim['value'])+'? '
                       'Use only these observations; distinguish strings, integers, and booleans. Missing evidence is insufficient.')
        question = {'name': f'q{i}', 'kind': 'yesno', 'instructions': instruction,
                    'yes': 'The observed value is exactly the asserted typed scalar.',
                    'no': 'The observed value is a different typed scalar.'}
        if len(source)>24000 or len(instruction)>6000:
            row['status']='input_budget';continue
        # Group only identical sources AND exact citation sets; no cross-tenant reuse.
        key = (source, tuple(sorted(tuple(c) for c in citations)))
        groups[key].append((i, question, citations, exact['verdict']))
        row['status']='pending'
    proposals = []; calls = failures = scores = loads = 0
    if groups:
        try:
            backend = EncoderBackend(model_path, model_sha)
            loads = 1
        except Exception:
            backend = None
        for (source, _), group in groups.items():
            try:
                if backend is None:
                    raise ValueError('model unavailable')
                request = {'schema': SCHEMA, 'mode': 'shadow', 'source': source,
                           'questions': [x[1] for x in group]}
                calls += 1
                out = analyze(request, [backend])
                if out['requestDigest'] != digest(request) or out['productionEligible'] is not False or out['advisoryOnly'] is not True or not all(a['refused'] is True for a in out['answers']):
                    raise ValueError('shadow authority or request mismatch')
                report, = out['reports']
                if report.get('error') or report['modelSha256'] != model_sha or len(report['diagnostics']) != len(group):
                    raise ValueError('invalid model report')
                staged=[]
                for (i,q,citations,expected),d in zip(group,report['diagnostics'],strict=True):
                    if d['name']!=q['name'] or d['kind']!='yesno':
                        raise ValueError('shadow question identity')
                    p={'supported':d['probabilities']['yes'],'contradicted':d['probabilities']['no'],'unknown':d['unknownProbability']}
                    top=[k for k,v in p.items() if v==max(p.values())]
                    predicted=top[0] if len(top)==1 else 'tie'
                    proposal=None if predicted=='tie' else {'id':claims[i]['id'],'claimSha256':rows[i]['claimSha256'],
                         'modelSha256':model_sha,'verdict':predicted,'probabilities':p,'citations':citations}
                    staged.append((i,predicted,expected,proposal,out['requestDigest']))
                for i,predicted,expected,proposal,request_pin in staged:
                    rows[i].update(status='scored',prediction=predicted,matchesExact=predicted==expected,requestSha256=request_pin)
                    if proposal is not None:proposals.append(proposal)
                scores+=len(staged)
            except Exception:
                failures+=1
                for i,_,_,_ in group:rows[i]['status']='model_unavailable_or_invalid'
    return proposals, {'schema':'butler.local-evidence-shadow/v1','modelSha256':model_sha,
        'modelLoads':loads,'modelBatches':calls,'failedBatches':failures,'scoredClaims':scores,
        'matchedExact':sum(r.get('matchesExact') is True for r in rows),
        'withheld':len(rows),'claims':rows,'advisoryOnly':True,'productionEligible':False,
        'authorization':'none','activation':False}

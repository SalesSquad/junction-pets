import json,hashlib,sys
from pathlib import Path
from collections import defaultdict
def need(ok,msg):
 if not ok:raise ValueError(msg)
def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
a=json.load(open('result1.json'));b=json.load(open('result2.json'))
for x in (a,b):
 x.pop('loadMs')
 for p in x['batches']:p.pop('wallMs')
need(a==b,'non-timing model replay mismatch')
prior=json.load(open('notes-prior.json'));apple=json.load(open('apple-first.json'))
need(digest('notes-prior.json')=='d4ab0ec035c7f84a15740fb86f9d72742d871af4b47db054f220ec5d67187400','baseline digest')
need(digest('apple-first.json')=='6582fcb7a8cc4ab496c60c98b097381e7f99b10bc3169e3a89c3ad6d306e6ccb','apple receipt')
manifest=json.load(open('fresh-manifest.json'));lex=json.load(open('fresh-lexical.json'))
need(digest('fresh-manifest.json')=='de23225fdfaa95947dcf9a9ffff7f41071116087df2670ce2e75c4ffb908f3f7','frozen fresh digest')
notes_input=json.load(open('notes-input.json'));fresh=json.load(open('fresh-input.json'))
rows=[]
for panel in a['notes']:
 name=panel['panel']; pr={r['id']:r for r in prior['panels'][name]['rows']}
 ap={r['id']:r for p in apple['panels'] if p['panel']==name for r in p['rows']}
 pool=next(p for p in notes_input if p['panel']==name)
 for r in panel['rows']:
  q=pr[r['id']];n=ap[r['id']]
  eligible={d['id'] for d in pool['documents'] if d['partition']==r['partition']}
  need(q['locale']==n['locale']==r['locale'] and q['partition']==n['partition']==r['partition'],'row mapping')
  for ids in (r['rankIds'],q['originalRank'],n['rankIds']):need(set(ids)<=eligible and len(set(ids))==len(ids),'rank scope')
  rows.append({'panel':name,'id':r['id'],'direction':r['locale']+'-en','state':q['expectedState'],'targets':q['targetIds'],
  'lexical':q['originalRank'],'apple':n['rankIds'],'e5':r['rankIds'],'e5QueryInvalid':r['queryInvalid'],'e5UnscoredDocs':r['unscoredDocs']})
def key(r):return (r['queryId'],r['documentLocale'],r['withdrawFamily'])
e5r={key(r):r for r in a['freshAllPools']};lxr={key(r):r for r in lex['rows']}
need(len(e5r)==len(a['freshAllPools'])==len(lxr)==len(lex['rows']),'pool identity')
for r in manifest['rows']:
 k=(r['queryId'],r['documentLocale'],r['sourceFamily'] if r['expectedState']=='withdrawn' else None)
 e=e5r[k];l=lxr[k];pool={d['id'] for d in fresh['documents'] if d['locale']==k[1] and (k[2] is None or d['family']!=k[2])}
 need((r['targetId'] in pool)==(r['expectedState']=='present'),'target membership')
 for ids in (e['rankIds'],l['rankIds']):need(set(ids)<=pool and len(set(ids))==len(ids),'fresh rank scope')
 rows.append({'panel':'fresh40','id':r['id'],'direction':r['queryLocale']+'-'+r['documentLocale'],'state':r['expectedState'],'targets':[r['targetId']] if r['expectedState']=='present' else [],
 'lexical':l['rankIds'],'lexicalDiscovery':l['discovery'],'lexicalSemanticSupportEstablished':l['semanticSupportEstablished'],
 'e5':e['rankIds'],'e5QueryInvalid':e['queryInvalid'],'e5UnscoredDocs':e['unscoredDocs']})
need(len(rows)==96 and len({(r['panel'],r['id']) for r in rows})==96,'total row identity')
s={}
for panel in ('exposed36','prospective20','fresh40','notes56'):
 p=[r for r in rows if r['panel']==panel or panel=='notes56' and r['panel']!='fresh40'];s[panel]={}
 for d in sorted({r['direction'] for r in p}):
  rr=[r for r in p if r['direction']==d]
  pos=[r for r in rr if r['state']=='present'];neg=[r for r in rr if r['state'] in ('unknown','withdrawn')];conf=[r for r in rr if r['state']=='conflict']
  m={'present':len(pos),'missingOrWithdrawn':len(neg),'conflict':len(conf),'e5QueryInvalid':sum(r['e5QueryInvalid'] for r in rr),'e5UnscoredDocs':sum(r['e5UnscoredDocs'] for r in rr)}
  for arm in ('lexical','apple','e5'):
   if arm not in rr[0]:continue
   m[arm]={'hit1':sum(r['targets'][0] in r[arm][:1] for r in pos),'hit3':sum(r['targets'][0] in r[arm][:3] for r in pos),
   'missingRankNonempty':sum(bool(r[arm]) for r in neg),'conflictBothTop3':sum(set(r['targets'])<=set(r[arm][:3]) for r in conf)}
  s[panel][d]=m
q={'schema':'butler.e5-onnx-transfer-eval/v1','sourceFreeze':'cd99c64ceb1ca2a69a4815da3a85d0ebded9fafc','model':{'revision':a['modelRevision'],'variant':a['variant'],'pins':a['modelPins'],'runtime':a['runtime']},
 'inputs':a['inputPins'],'baseline':{'lexicalRevision':'277eee79ed38a8f3b25555327677fb0c79e20994','lexicalBlob':'eb953797563514f5b34250e1fe3033c3d113dd99','notesPriorSha256':digest('notes-prior.json'),'applePriorSha256':digest('apple-first.json'),'freshLexicalSha256':digest('fresh-lexical.json')},
 'actualRuns':{'normalSha256':digest('result1.json'),'optimizedSha256':digest('result2.json'),'equalExceptTiming':True,'batches':a['batches'],'wheelsReceiptSha256':digest('wheels-receipt.json'),'requirementsLockSha256':digest('requirements.lock')},'summary':s,'rows':rows,'fit':False,'trainingEligible':False,'productionEligible':False}
Path('evaluation.json').write_text(json.dumps(q,indent=2,sort_keys=True,allow_nan=False)+'\n')
print(json.dumps(s,indent=2))

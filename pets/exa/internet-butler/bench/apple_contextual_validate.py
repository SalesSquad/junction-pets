import json,hashlib,sys
from pathlib import Path
def need(x,msg):
 if not x:raise ValueError(msg)
a=json.load(open('native1.json'));b=json.load(open('native2.json'))
prior=json.load(open('prior.json'));labels=json.load(open('labels.json'));packet=json.load(open('model-input.json'))
need(a['inputSha256']==b['inputSha256']==hashlib.sha256(Path('model-input.json').read_bytes()).hexdigest(),'input digest')
for run in (a,b):
 need(run['dimensions']==512,'dimension')
 for p in run['panels']:
  for batch in p['batches']:batch.pop('wallMs')
need(a==b,'non-timing replay mismatch')
expected={(x['panel'],x['id']):x for x in labels}
summary={}
for p in a['panels']:
 name=p['panel']; rows=p['rows']; pm=next(x for x in packet if x['panel']==name)
 ref={x['id']:x for x in prior['panels'][name]['rows']}
 need(len(rows)==len(ref)==len({x['id'] for x in rows}),'row identity')
 out={}
 for locale in ('en','fi'):
  v={'present':0,'lexicalHit1':0,'lexicalHit3':0,'nativeHit1':0,'nativeHit3':0,'missing':0,'lexicalMissingRank':0,'nativeMissingRank':0,'conflict':0,'lexicalBothTop3':0,'nativeBothTop3':0,'queryInvalid':0,'unscoredDocOccurrences':0}
  for r in rows:
   if r['locale']!=locale:continue
   ans=expected[(name,r['id'])]; lex=ref[r['id']]
   need(ans['locale']==r['locale']==lex['locale'] and ans['partition']==r['partition']==lex['partition'],'locale partition')
   need(ans['expectedState']==lex['expectedState'] and ans['targetIds']==lex['targetIds'],'expected identity')
   pool={x['id'] for x in pm['documents'] if x['partition']==r['partition']}
   need(len(pool)==r['poolCount'] and set(r['rankIds'])<=pool and len(set(r['rankIds']))==len(r['rankIds']),'rank pool')
   ids=ans['targetIds']; l=lex['originalRank']; n=r['rankIds']
   if ans['expectedState']=='present':
    v['present']+=1;v['lexicalHit1']+=ids[0] in l[:1];v['lexicalHit3']+=ids[0] in l[:3];v['nativeHit1']+=ids[0] in n[:1];v['nativeHit3']+=ids[0] in n[:3]
   elif ans['expectedState']=='unknown':
    v['missing']+=1;v['lexicalMissingRank']+=bool(l);v['nativeMissingRank']+=bool(n)
   elif ans['expectedState']=='conflict':
    v['conflict']+=1;v['lexicalBothTop3']+=set(ids)<=set(l[:3]);v['nativeBothTop3']+=set(ids)<=set(n[:3])
   else:raise ValueError('state')
   v['queryInvalid']+=r['queryInvalid'];v['unscoredDocOccurrences']+=r['unscoredDocs']
  out[locale]=v
 summary[name]=out
need(sum(x['present']+x['missing']+x['conflict'] for v in summary.values() for x in v.values())==56,'count')
print(json.dumps(summary,separators=(',',':')))

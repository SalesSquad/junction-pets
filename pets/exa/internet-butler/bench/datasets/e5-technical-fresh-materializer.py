import json,hashlib
from pathlib import Path
def sha(b):return hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
source=json.load(open('sources.json')); selectors=json.load(open('selectors.json')); docs=[]; queries=[]; rows=[]; meta=[]
for s in selectors:
 src=source[s['src']]; raw=src['content'].encode()
 if blob(raw)!=src['blob']:raise ValueError('source blob '+s['id'])
 lo=raw.index(s['start'].encode()); hi=raw.index(s['end'].encode(),lo+1); excerpt=raw[lo:hi]
 text=excerpt.decode()
 if text.count(s['answer'])!=1:raise ValueError('answer span not unique '+s['id'])
 ans=excerpt.index(s['answer'].encode())
 docs.append({'id':s['id'],'family':s['family'],'locale':s['lang'],'text':text})
 meta.append({'id':s['id'],'family':s['family'],'locale':s['lang'],'repository':src['repository'],'revision':src['ref'],'path':src['path'],'gitBlob':src['blob'],'sourceSha256':sha(raw),'sourceBytes':len(raw),'excerptStart':lo,'excerptEnd':hi,'excerptSha256':sha(excerpt),'answerStart':ans,'answerEnd':ans+len(s['answer'].encode()),'answerSha256':sha(s['answer'].encode()),'rights':'owner-private-evaluation-only'})
 for qlang in ('en','fi'):
  qid=s['id']+'-'+qlang; queries.append({'id':qid,'locale':qlang,'question':s[qlang]})
  rows.append({'id':qid+'-present','queryId':qid,'queryLocale':qlang,'documentLocale':s['lang'],'targetId':s['id'],'sourceFamily':s['family'],'expectedState':'present'})
  rows.append({'id':qid+'-withdrawn','queryId':qid,'queryLocale':qlang,'documentLocale':s['lang'],'targetId':s['id'],'sourceFamily':s['family'],'expectedState':'withdrawn'})
for i,a in enumerate(meta):
 for b in meta[i+1:]:
  if a['gitBlob']==b['gitBlob'] and a['excerptStart']<b['excerptEnd'] and b['excerptStart']<a['excerptEnd']:raise ValueError('overlap')
packet={'documents':docs,'queries':queries}
rb=json.dumps(packet,ensure_ascii=False,separators=(',',':')).encode()
Path('fresh-input.json').write_bytes(rb)
manifest={'schema':'butler.e5-technical-fresh-source-reference/v1','scope':'source-group holdout before scoring, agent-authored literal source labels, not blind or human gold','fit':False,'trainingEligible':False,'productionEligible':False,'sourceGroupDisclosure':'Wind family conservatively groups Harmaja/Kisatuuli; five repos, four families distinct from Notes56; some repos historically observed in other owner metadata tasks, no global contamination claim','modelInputSha256':sha(rb),'documents':meta,'queries':queries,'rows':rows}
Path('fresh-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print('fresh',len(docs),len(queries),len(rows),sha(rb),sha(Path('fresh-manifest.json').read_bytes()))

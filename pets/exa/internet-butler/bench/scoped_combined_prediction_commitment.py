import json,hashlib
from pathlib import Path
def need(v):
 if not v:raise ValueError("commitment invariants")
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
rows=[];batches={}
for lang in ('en','fi'):
 a=json.load(open('fresh-'+lang+'-default.json'));b=json.load(open('fresh-'+lang+'-e5.json'));r=json.load(open('fresh-'+lang+'-replay.json'))
 need(len(a['rows'])==len(b['rows'])==len(r['results'])==16)
 need(r['sourceBytesMatched'] and r['extractionReplayed'] and not r['humanReviewPerformed'])
 need(a['sourceAuditDigest']==b['sourceAuditDigest'])
 batches[lang]={'requestSha256':sha('fresh-'+lang+'-request.json'),'defaultSha256':sha('fresh-'+lang+'-default.json'),'e5Sha256':sha('fresh-'+lang+'-e5.json'),'replaySha256':sha('fresh-'+lang+'-replay.json'),'discoveryInputSha256':b['discoveryInputSha256'],'defaultAuditDigest':a['auditDigest'],'e5AuditDigest':b['auditDigest'],'replayDigest':r['replayDigest'],'coverage':b['coverage'],'e5Receipt':b['discoveryReceipt']}
 for x,y,z in zip(a['rows'],b['rows'],r['results']):
  need(x['id']==y['id']==z['id'])
  need(x['answerState']==y['answerState'] and x['choices']==y['choices'] and x['scopeObservations']==y['scopeObservations'] and x['packet']==y['packet'])
  need(z['sourceBytesMatched'] and z['extractionReplayed'] and not z['humanReviewPerformed'])
  selected={}
  if x['answerState']!='unknown':
   for o in x['scopeObservations']:
    if o['status']!='literal':continue
    v=o['valueAnchor'];selected[(o['sourceId'],v['start'],v['end'])]={'sourceId':o['sourceId'],'start':v['start'],'end':v['end'],'sha256':v['sha256'],'value':o['value']}
  need(len(selected)==sum(len(c['refs']) for c in x['choices']))
  rows.append({'id':x['id'],'language':lang,'defaultAnswerState':x['answerState'],'e5AnswerState':y['answerState'],'choices':x['choices'],'selectedAnchors':list(selected.values()),'scopeObservations':x['scopeObservations'],'defaultDiscovery':x['discovery'],'e5Discovery':y['discovery'],'packetSha256':x['packet']['integrity']['sha256'],'sourceBytesMatched':z['sourceBytesMatched'],'extractionReplayed':z['extractionReplayed']})
receipt={'schema':'butler.scoped-combined-heldout-predictions/v1','candidateFreeze':'bbd663761dbf87e1a7ee1f03d34972713ec1cb9c','inputSha256':sha('fresh-input.json'),'inputMetadataRevision':'eba5f05a46d328f5c9430565349b12050725e885','labelsOpened':False,'batches':batches,'rows':rows,'modelPromotion':False,'sourceBodiesRetained':False}
Path('fresh-predictions-commitment.json').write_text(json.dumps(receipt,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n')
print('rows',len(rows),'commitment',sha('fresh-predictions-commitment.json'))
print('E5 available',sum(bool(x['e5Discovery']['e5']['rankedSourceIds']) for x in rows),'unavailable candidate occurrences',sum(len(x['e5Discovery']['e5']['unavailableSourceIds']) for x in rows))

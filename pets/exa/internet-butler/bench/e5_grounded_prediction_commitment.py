import json,hashlib
from pathlib import Path
def sha(v):return hashlib.sha256(v.encode() if isinstance(v,str) else v).hexdigest()
p=Path('heldout-predictions1.json');q=Path('heldout-predictions2.json');a=json.loads(p.read_bytes());b=json.loads(q.read_bytes())
if not a['labelsOpened'] is False or not b['labelsOpened'] is False:raise ValueError('not label-free')
for x in (a,b):x.pop('modelRankSha256')
if a!=b:raise ValueError('replay mismatch')
rows=[]
for r in a['rows']:
 arms={}
 for k,v in r['arms'].items():
  arms[k]={'state':v['state'],'selections':[{'documentId':x['documentId'],'startByte':x['startByte'],'endByte':x['endByte'],'spanSha256':x['sha256'],'valueSha256':sha(x['value'])} for x in v.get('selections',[])],
  'auditDigest':v.get('auditDigest'),'replayDigest':v.get('replayDigest'),'sourceBytesMatched':v.get('sourceBytesMatched',False),'extractionReplayed':v.get('extractionReplayed',False)}
 rows.append({'id':r['id'],'locale':r['locale'],'lexicalRawRank':r['lexicalRawRank'],'e5RawRank':r['e5RawRank'],'e5RankingInvalid':r['e5RankingInvalid'],'arms':arms})
out={'schema':'butler.e5-grounded-frozen-prediction-commitment/v1','candidateFreeze':a['candidateFreeze'],'harnessFreeze':'6cb1a56ff0d4c0d095e814db33c03157955bf83f','scoringFreeze':'cee7c5493d0d7d072ee81963d19515f0982fd480',
 'inputSha256':a['inputSha256'],'rawPredictionSha256':sha(p.read_bytes()),'replayPredictionSha256':sha(q.read_bytes()),'rawRankSha256':sha(Path('heldout-rank1.json').read_bytes()),'replayRankSha256':sha(Path('heldout-rank2.json').read_bytes()),'equalPredictionsExceptRankReceiptTimingDigest':True,
 'labelsOpened':False,'fit':False,'metadataOnly':True,'rows':rows}
Path('frozen-prediction-commitment.json').write_text(json.dumps(out,sort_keys=True,separators=(',',':'))+'\n')
print(sha(Path('frozen-prediction-commitment.json').read_bytes()),len(rows))

"""Independent in-memory reconstruction of the demo reservation state machine."""
def execute(item,store,results,stage,verify=lambda _:None):
 verify(item['sourceCommit']); reservation=store.reserve(item['requestId'],item['envelopeDigest'],item['handoffsDigest'])
 if not store.current(reservation): raise RuntimeError('RESERVATION_NOT_CURRENT')
 if not reservation['created']:
  prior=results.read(reservation)
  if prior is None: raise RuntimeError('IN_PROGRESS_OR_OUTCOME_UNKNOWN_NO_AUTOMATIC_RETRY')
  return {'replayed':True,'result':prior}
 try:
  verify(item['sourceCommit'])
  if not store.current(reservation): raise RuntimeError('RESERVATION_NOT_CURRENT')
  evidence=stage('evidence')
  verify(item['sourceCommit'])
  if not store.current(reservation): raise RuntimeError('RESERVATION_NOT_CURRENT')
  observation=stage('model',evidence)
  if not isinstance(observation,dict) or observation.get('kind')!='public-synthetic-developer-demo': raise RuntimeError('INVALID_STAGE_RESULT')
  result={'status':'completed','sourceCommit':item['sourceCommit'],'requestId':item['requestId'],'envelopeDigest':item['envelopeDigest'],'handoffsDigest':item['handoffsDigest'],'observation':observation,'chibiHostVerified':False,'signedReceiptVerified':False}
 except Exception:
  result={'status':'failed','sourceCommit':item['sourceCommit'],'requestId':item['requestId'],'error':'STAGE_FAILED_OR_OUTCOME_UNKNOWN','automaticRetryAllowed':False,'chibiHostVerified':False,'signedReceiptVerified':False}
 verify(item['sourceCommit'])
 if not store.current(reservation): raise RuntimeError('RESERVATION_NOT_CURRENT')
 results.save(reservation,result)
 return {'replayed':False,'result':result}

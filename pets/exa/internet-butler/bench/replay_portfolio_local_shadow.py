"""Historical exact Factory/Taimi bytes with a synthetic navigation/Work envelope.
Actual local model, no live Knowledge OS request, no permission, no training.
"""
import argparse
import json
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'gpu'))
from portfolio_grounding import Scope, sha
from portfolio_rag_advice import SourcePin, SourceDocument, SourceBinding, rag_advice, encoded, git_blob
MODEL_PIN='2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f'
PINS=[SourcePin('factory','SalesSquad/factory','9dea2026e95630ee56fe09a8ef1a002c265fbc00'),SourcePin('taimi-native','SalesSquad/Taimi-native','82cb96e93f363353b0a08867eb6f224b84f6d954')]
SOURCES=[('knowledge/capsules/application-ui/capability.json','c69dc1a71383d607d54df04d6eeb158ec0f437cb','d5fb89c78f9eb61d765fe97bb86072c7e966c7977b59763f319b119640ca1090'),('agent-plugins/fmkit/plugin.json','1d1014aa2b35dd8bdbeeee711400ab805b80a902','532ad755995788b97ec85fe773ece83f040588aad6eae60110b94ec1c3ba1ca2')]
def need(ok,msg):
    if not ok:raise ValueError(msg)
def replay(factory,taimi,model):
    docs=[]
    for pin,(path,blob,digest),raw in zip(PINS,SOURCES,[factory,taimi],strict=True):
        need(git_blob(raw)==blob and sha(raw)==digest,'historical source pin')
        docs.append(SourceDocument(pin.project_id,pin.revision,path,blob,digest,'benign_product_metadata',raw))
    task={'projectId':'factory','repository':PINS[0].repository,'sourceSha':PINS[0].revision,'workId':'synthetic-butler-local-shadow-replay','ledgerSha':'b'*40}
    snapshot={'graph_sha256':'1'*64,'index_sha256':'2'*64}
    packet={'schema':'nexus.federated-context-supplement/v1',**task,'sourceStatus':'agent_supplied_navigation_only','executionAuthorized':False,'modelCalls':0,
            'coverage':[{'projectId':p.project_id,'listing':'unavailable'} for p in PINS],**{k:0 for k in ('missingSearches','partialSearches','unavailableSearches','staleRecordObservations','unsupportedRecordObservations','omittedCount')},
            'portfolioGraph':{'snapshot':snapshot,'sourceStatus':'snapshot_and_explicit_tree_navigation_only','executionAuthorized':False,'queriesObserved':1,'queriesMissing':0,'omittedCount':0,
            'coverage':[{'projectId':p.project_id,'repository':p.repository.lower(),'matches':1,'indexedNoMatch':0,'notIndexed':0,'treeObservations':1} for p in PINS],
            'refs':[{'projectId':p.project_id,'sourceRevision':p.revision,'sourceVerificationRequired':True,'kind':'explicit_local_git_tree','blobSha':d.blob_sha,'sourceRef':f'https://github.com/{p.repository.lower()}/blob/{d.revision}/{d.path}'} for p,d in zip(PINS,docs,strict=True)]}}
    pin=sha(encoded(packet));packet['supplementSha256']=pin;raw=encoded(packet)
    ctx={'workId':task['workId'],'phase':'during','tenant':'synthetic-owner-review','entity':task['repository'],'revision':task['sourceSha']}
    def scope(f):return Scope(ctx['tenant'],ctx['entity'],ctx['revision'],f,'product-metadata','exact')
    specs=[('factory-kind',0,('implementation','kind'),'source',None),('fmkit-name',1,('name',),'fmkit',None),('fmkit-version-incorrect',1,('version',),'9.9.9',None),('missing-runtime',1,('runtime_verified',),True,None),('stale-factory',0,('id',),'application-ui','84e4512cfde6bcac87aa2f8d4b6bee7aa2ebd5fe')]
    claims=[];bindings=[]
    for cid,i,selector,value,stale in specs:
        s=scope(cid);claims.append({'id':cid,'scope':s,'value':value});d=docs[i];bindings.append(SourceBinding(s,d.project_id,stale or d.revision,d.path,selector))
    phases=[]
    for phase in ('before','during','after'):
        args=({**ctx,'phase':phase},task,raw,pin,snapshot,PINS,docs,bindings,claims)
        exact=rag_advice(*args);out=rag_advice(*args,shadow_model_path=model,shadow_model_sha256=MODEL_PIN)
        need(exact['claims']==out['claims'],'shadow changed exact result')
        need([r['verdict'] for r in out['claims']]==['supported','supported','contradicted','unknown','unknown'],'unexpected exact result')
        s=out['localDecisionShadow'];v=out['decisionVerification']
        need(s['modelLoads']==1 and s['scoredClaims']==3 and s['failedBatches']==0 and s['withheld']==5,'shadow counts')
        need(v['threshold']==1.01 and all(r['verdict']=='abstain' for r in v['claims']),'recipient refusal')
        phases.append({'phase':phase,'exactVerdicts':[r['verdict'] for r in out['claims']],'modelBatches':s['modelBatches'],'scoredClaims':s['scoredClaims'],'matchedExact':s['matchedExact'],'sourceHeld':sum(r['status']=='source_held' for r in s['claims']),'withheld':s['withheld'],'receiptSha256':sha(encoded(out)),'predictions':[{'id':r['id'],'prediction':r['prediction'],'status':r['status']} for r in s['claims']]})
    return {'schema':'butler.local-shadow-historical-source-replay/v1','sourcePins':[{'repository':p.repository,'revision':p.revision,'blob':d.blob_sha,'sha256':d.source_sha256} for p,d in zip(PINS,docs,strict=True)],'navigationEnvelope':'synthetic; not actual Knowledge OS output','modelSha256':MODEL_PIN,'phases':phases,'accepted':0,'productionEligible':False,'activation':False,'liveWork':False}
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--factory-doc',type=Path,required=True);a.add_argument('--taimi-doc',type=Path,required=True);a.add_argument('--model',type=Path,default=ROOT/'bench/models/typed-encoder-v2.json');x=a.parse_args();print(json.dumps(replay(x.factory_doc.read_bytes(),x.taimi_doc.read_bytes(),x.model),indent=2))

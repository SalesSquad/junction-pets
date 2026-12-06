"""Exact benign Factory/Taimi source replay; no fetch or training.

The operator supplies the original Notes/Agents packet and exact admitted
Git source bytes. This uses an existing research checkpoint for ordering only.
"""
import argparse
from dataclasses import replace
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"gpu"))
from portfolio_grounding import Scope,sha
from portfolio_rag_advice import SourcePin,SourceDocument,SourceBinding,rag_advice,encoded

TASK={"projectId":"factory","repository":"SalesSquad/factory",
      "sourceSha":"9dea2026e95630ee56fe09a8ef1a002c265fbc00",
      "workId":"synthetic-butler-rag-replay","ledgerSha":"a532b2f4cfbf33397f435d7b1a5cebcfe4328723"}
SNAPSHOT={"graph_sha256":"ea096d27acd6f51c236483aafb292fe586aeff0610d8e6f02e32dc1371137648",
          "index_sha256":"0fa87fa0e39a366e699cd3beba75afdd3cf2d7107f40857bccf579918d0f7d2e"}
SUPPLEMENT="4f14951d8b54a4bddc02755b8fb957b7c4fa95a2b4a32a115790193d0b243033"
PINS=[SourcePin("factory","SalesSquad/factory",TASK["sourceSha"]),
      SourcePin("taimi-native","SalesSquad/Taimi-native","82cb96e93f363353b0a08867eb6f224b84f6d954")]
MODEL_PIN="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"


def require(ok, message):
    if not ok:raise ValueError(message)


def replay(supplement, factory, taimi, model):
    docs=[
        SourceDocument("factory",PINS[0].revision,"knowledge/capsules/application-ui/capability.json",
            "c69dc1a71383d607d54df04d6eeb158ec0f437cb",
            "d5fb89c78f9eb61d765fe97bb86072c7e966c7977b59763f319b119640ca1090",
            "benign_product_metadata",factory),
        SourceDocument("taimi-native",PINS[1].revision,"agent-plugins/fmkit/plugin.json",
            "1d1014aa2b35dd8bdbeeee711400ab805b80a902",
            "532ad755995788b97ec85fe773ece83f040588aad6eae60110b94ec1c3ba1ca2",
            "benign_product_metadata",taimi),
    ]
    ctx={"workId":TASK["workId"],"phase":"during","tenant":"synthetic-owner-review",
         "entity":TASK["repository"],"revision":TASK["sourceSha"]}
    def scope(field):return Scope(ctx["tenant"],ctx["entity"],ctx["revision"],field,"product-metadata","exact")
    claims=[{"id":"factory-kind","scope":scope("implementation.kind"),"value":"source"},
            {"id":"fmkit-name","scope":scope("name"),"value":"fmkit"},
            {"id":"fmkit-version-incorrect","scope":scope("version"),"value":"9.9.9"},
            {"id":"missing-runtime","scope":scope("runtime_verified"),"value":True},
            {"id":"stale-factory","scope":scope("stale-id"),"value":"application-ui"}]
    bindings=[
        SourceBinding(claims[0]["scope"],docs[0].project_id,docs[0].revision,docs[0].path,("implementation","kind")),
        SourceBinding(claims[1]["scope"],docs[1].project_id,docs[1].revision,docs[1].path,("name",)),
        SourceBinding(claims[2]["scope"],docs[1].project_id,docs[1].revision,docs[1].path,("version",)),
        SourceBinding(claims[3]["scope"],docs[1].project_id,docs[1].revision,docs[1].path,("runtime_verified",)),
        SourceBinding(claims[4]["scope"],docs[0].project_id,"84e4512cfde6bcac87aa2f8d4b6bee7aa2ebd5fe",docs[0].path,("id",)),
    ]
    expected=["supported","supported","contradicted","unknown","unknown"]
    results=[]
    for phase in ("before","during","after"):
        args=({**ctx,"phase":phase},TASK,supplement,SUPPLEMENT,SNAPSHOT,PINS,docs,bindings,claims)
        exact=rag_advice(*args)
        scored=rag_advice(*args,model_path=model,model_sha256=MODEL_PIN)
        require([r["verdict"] for r in scored["claims"]]==expected,"unexpected exact-source verdict")
        require([(r["verdict"],r["citations"]) for r in scored["claims"]]==
                [(r["verdict"],r["citations"]) for r in exact["claims"]],"ranking changed exact evidence")
        require(scored["encoderProvenance"]["rankerInvocations"]==3 and
                scored["encoderProvenance"]["failedInvocations"]==0,"unexpected scoring")
        require(scored["authorization"]=="none" and not scored["activation"] and
                not scored["productionEligible"],"advisory boundary")
        results.append({"phase":phase,"adviceSha256":sha(encoded(scored)),
                        "verdicts":[{"id":r["id"],"verdict":r["verdict"],"reason":r["reason"],
                                     "citationProvenance":r["citationProvenance"]} for r in scored["claims"]],
                        "encoder":scored["encoderProvenance"]})
    # Real-source negative controls cannot invoke an encoder before admission.
    for invalid_context,invalid_docs,invalid_pin in [
        ({**ctx,"tenant":"foreign"},docs,SUPPLEMENT),
        (ctx,[replace(docs[0],raw=factory+b" "),docs[1]],SUPPLEMENT),
        (ctx,docs,"f"*64),
    ]:
        try:
            rag_advice(invalid_context,TASK,supplement,invalid_pin,SNAPSHOT,PINS,invalid_docs,bindings,claims,
                       model_path=model,model_sha256=MODEL_PIN)
        except ValueError:pass
        else:raise ValueError("negative control admitted")
    return {"schema":"butler.portfolio-rag-source-replay/v1","supplementBytesSha256":sha(supplement),
            "retrieval":scored["retrievalProvenance"],"sources":scored["sourceProvenance"],
            "modelSha256":MODEL_PIN,"phases":results,"negativeControls":3,
            "advisoryOnly":True,"modelPromotion":False,"liveWork":False}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--supplement",type=Path,required=True)
    p.add_argument("--factory-doc",type=Path,required=True)
    p.add_argument("--taimi-doc",type=Path,required=True)
    p.add_argument("--model",type=Path,default=ROOT/"bench/models/typed-encoder-v2.json")
    a=p.parse_args()
    print(json.dumps(replay(a.supplement.read_bytes(),a.factory_doc.read_bytes(),a.taimi_doc.read_bytes(),a.model),
                     ensure_ascii=True,sort_keys=True,indent=2))
if __name__=="__main__":main()

import copy
import json
from dataclasses import replace
from pathlib import Path
import unittest

from portfolio_grounding import Scope, sha
from portfolio_rag_advice import SourcePin, SourceDocument, SourceBinding, rag_advice, encoded, git_blob

MODEL = Path(__file__).resolve().parents[1] / "bench/models/typed-encoder-v2.json"
MODEL_PIN = "2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"


class RAGAdviceTests(unittest.TestCase):
    def setUp(self):
        self.task = {"projectId":"factory","repository":"SalesSquad/factory","sourceSha":"a"*40,
                     "workId":"fixture-work","ledgerSha":"b"*40}
        self.context = {"workId":"fixture-work","phase":"during","tenant":"synthetic",
                        "entity":"SalesSquad/factory","revision":"a"*40}
        self.snapshot = {"graph_sha256":"1"*64,"index_sha256":"2"*64}
        self.pins = [SourcePin("factory","SalesSquad/factory","a"*40),
                     SourcePin("taimi","SalesSquad/Taimi-native","c"*40)]
        def document(project,rev,path,raw):
            return SourceDocument(project,rev,path,git_blob(raw),sha(raw),"benign_product_metadata",raw)
        self.docs = [document("factory","a"*40,"capsules/app.json",b'{"kind":"source","status":"ready","count":2}'),
                     document("taimi","c"*40,"plugins/fmkit.json",b'{"name":"fmkit","status":"ready","version":"0.1.0"}')]
        def scope(field): return Scope("synthetic","SalesSquad/factory","a"*40,field,"metadata","exact")
        self.scopes=[scope("kind"),scope("version"),scope("missing")]
        self.claims=[{"id":"kind","scope":self.scopes[0],"value":"source"},
                     {"id":"version","scope":self.scopes[1],"value":"9.9.9"},
                     {"id":"missing","scope":self.scopes[2],"value":True}]
        self.bindings=[SourceBinding(self.scopes[0],"factory","a"*40,"capsules/app.json",("kind",)),
                       SourceBinding(self.scopes[1],"taimi","c"*40,"plugins/fmkit.json",("version",)),
                       SourceBinding(self.scopes[2],"taimi","c"*40,"plugins/fmkit.json",("runtime",))]
        refs = [{"projectId":d.project_id,"sourceRevision":d.revision,"sourceVerificationRequired":True,
                 "kind":"explicit_local_git_tree","blobSha":d.blob_sha,
                 "sourceRef":f"https://github.com/{p.repository.lower()}/blob/{d.revision}/{d.path}"}
                for p,d in zip(self.pins,self.docs)]
        refs.append({"projectId":"factory","sourceRevision":"d"*40,"sourceVerificationRequired":True,
                     "kind":"historical_graph_ref","sourceRef":f"https://github.com/salessquad/factory/blob/{'d'*40}/capsules/app.json"})
        self.packet={"schema":"nexus.federated-context-supplement/v1",**self.task,
                     "sourceStatus":"agent_supplied_navigation_only","executionAuthorized":False,"modelCalls":0,
                     "coverage":[{"projectId":p.project_id,"listing":"unavailable"} for p in self.pins],
                     **{k:0 for k in ("missingSearches","partialSearches","unavailableSearches","staleRecordObservations","unsupportedRecordObservations","omittedCount")},
                     "portfolioGraph":{"snapshot":self.snapshot,"sourceStatus":"snapshot_and_explicit_tree_navigation_only",
                     "executionAuthorized":False,"queriesObserved":1,"queriesMissing":1,"omittedCount":3,
                     "coverage":[{"projectId":p.project_id,"repository":p.repository.lower(),
                                  "matches":1,"indexedNoMatch":0,"notIndexed":0,"treeObservations":1}
                                 for p in self.pins],"refs":refs}}

    def seal(self,packet=None):
        value=copy.deepcopy(self.packet if packet is None else packet)
        digest=sha(encoded(value));value["supplementSha256"]=digest
        return encoded(value),digest

    def run_advice(self, *, packet=None, context=None, task=None, docs=None, bindings=None, claims=None, pins=None, snapshot=None, model=False, decision=None):
        raw,digest=self.seal(packet)
        args=(context if context is not None else self.context, task if task is not None else self.task,raw,digest,
              snapshot if snapshot is not None else self.snapshot,pins if pins is not None else self.pins,
              docs if docs is not None else self.docs,bindings if bindings is not None else self.bindings,
              claims if claims is not None else self.claims)
        opts={} if decision is None else decision
        return rag_advice(*args,model_path=MODEL,model_sha256=MODEL_PIN,**opts) if model else rag_advice(*args,**opts)

    def test_exact_citations_and_coverage(self):
        out=self.run_advice()
        self.assertEqual([x["verdict"] for x in out["claims"]],["supported","contradicted","unknown"])
        self.assertEqual(out["reviewRequired"],["version","missing"])
        self.assertFalse(out["productionEligible"])
        self.assertFalse(out["activation"]);self.assertEqual(out["authorization"],"none")
        self.assertEqual(out["retrievalProvenance"]["staleNavigationRefs"],1)
        self.assertEqual(out["retrievalProvenance"]["queriesMissing"],1)
        self.assertEqual(out["retrievalProvenance"]["hqCoverage"]["missingOrPartialListings"],2)
        self.assertFalse(out["retrievalProvenance"]["coverageIsComplete"])
        self.assertEqual(out["retrievalProvenance"]["bindingGaps"],[{"claimId":"missing","reason":"missing_or_non_scalar_bound_field"}])
        c=out["claims"][0]["citationProvenance"][0]; raw=self.docs[0].raw
        self.assertEqual(raw[c["startByte"]:c["endByte"]],b'"source"')
        self.assertEqual(sha(raw[c["startByte"]:c["endByte"]]),c["spanSha256"])
        self.assertEqual(out["encoderProvenance"]["status"],"not_requested")

    def test_stale_or_missing_required_binding_retires_entire_scope(self):
        for new,reason,docs,packet in [
            (replace(self.bindings[0],revision="d"*40),"stale_source_revision",self.docs,self.packet),
            (replace(self.bindings[0],project_id="taimi",revision="c"*40,path="plugins/fmkit.json",selector=("name",)),"source_bytes_missing",self.docs[:1],self.packet),
        ]:
            out=self.run_advice(bindings=[self.bindings[0],new],docs=docs,claims=self.claims[:1],packet=packet,model=True)
            self.assertEqual(out["claims"][0]["verdict"],"unknown")
            self.assertEqual(out["retrievalProvenance"]["bindingGaps"][0]["reason"],reason)
            self.assertEqual(out["encoderProvenance"]["rankerInvocations"],0)
            self.assertEqual(out["encoderProvenance"]["status"],"not_invoked_no_eligible_spans")
        packet=copy.deepcopy(self.packet);packet["portfolioGraph"]["refs"]=packet["portfolioGraph"]["refs"][1:]
        self.assertEqual(self.run_advice(packet=packet)["retrievalProvenance"]["bindingGaps"][0]["reason"],"navigation_reference_missing")

    def test_foreign_identity_and_source_bytes_refused(self):
        for kwargs in [
            {"context":{**self.context,"tenant":"other"}},
            {"context":{**self.context,"entity":"SalesSquad/other"}},
            {"task":{**self.task,"workId":"foreign"}},
            {"docs":[replace(self.docs[0],project_id="other")]},
            {"docs":[replace(self.docs[0],revision="d"*40)]},
            {"docs":[replace(self.docs[0],raw=self.docs[0].raw+b" ")]},
            {"docs":[replace(self.docs[0],blob_sha="f"*40)]},
            {"docs":[replace(self.docs[0],data_scope="private_customer")]},
            {"bindings":[replace(self.bindings[0],selector=("credential",))]},
            {"bindings":[replace(self.bindings[0],selector=([],))]},
        ]:
            with self.subTest(kwargs=kwargs):
                with self.assertRaises(ValueError):self.run_advice(**kwargs)

    def test_packet_pin_coverage_and_ref_controls(self):
        raw,digest=self.seal()
        with self.assertRaises(ValueError):rag_advice(self.context,self.task,raw,"f"*64,self.snapshot,self.pins,self.docs,self.bindings,self.claims)
        with self.assertRaises(ValueError):self.run_advice(snapshot={"graph_sha256":"f"*64,"index_sha256":"2"*64})
        changes=[
            lambda d:d.update(executionAuthorized=True),
            lambda d:d["portfolioGraph"].update(executionAuthorized=True),
            lambda d:d["portfolioGraph"]["coverage"][0].update(repository="foreign/repo"),
            lambda d:d["portfolioGraph"]["coverage"][0].update(matches=0),
            lambda d:d["portfolioGraph"]["refs"][0].update(sourceRef="https://example.invalid/x"),
            lambda d:d["portfolioGraph"]["refs"][0].update(blobSha="f"*40),
            lambda d:d["portfolioGraph"]["refs"][0].update(sourceVerificationRequired=False),
            lambda d:d["portfolioGraph"]["refs"].append(d["portfolioGraph"]["refs"][0]),
        ]
        for change in changes:
            packet=copy.deepcopy(self.packet);change(packet)
            with self.assertRaises(ValueError):self.run_advice(packet=packet)

    def test_conflicting_scope_not_ranked(self):
        s=self.scopes[0]
        b=[SourceBinding(s,"factory","a"*40,"capsules/app.json",("kind",)),
           SourceBinding(s,"taimi","c"*40,"plugins/fmkit.json",("name",))]
        out=self.run_advice(bindings=b,claims=self.claims[:1],model=True)
        self.assertEqual(out["claims"][0]["reason"],"conflicting_observations")
        self.assertEqual(out["encoderProvenance"]["rankerInvocations"],0)

    def test_no_model_load_when_stale(self):
        raw,digest=self.seal()
        out=rag_advice(self.context,self.task,raw,digest,self.snapshot,self.pins,self.docs,
                       [replace(self.bindings[0],revision="d"*40)],self.claims[:1],
                       model_path=Path("/nonexistent/research-model.json"),model_sha256=MODEL_PIN)
        self.assertEqual(out["claims"][0]["verdict"],"unknown")
        self.assertEqual(out["encoderProvenance"]["status"],"not_invoked_no_eligible_spans")

    def test_invalid_model_with_eligible_scope_abstains(self):
        raw,digest=self.seal()
        out=rag_advice(self.context,self.task,raw,digest,self.snapshot,self.pins,self.docs,
                       self.bindings[:1],self.claims[:1],model_path=Path("/nonexistent/research-model.json"),
                       model_sha256=MODEL_PIN)
        self.assertEqual(out["claims"][0]["verdict"],"abstain")
        self.assertEqual(out["claims"][0]["reason"],"invalid_ranker")
        self.assertEqual(out["encoderProvenance"]["failedInvocations"],1)
        self.assertEqual(out["encoderProvenance"]["status"],"invalid_ranker")

    def test_duplicate_packet_key_refused(self):
        raw,digest=self.seal()
        changed=b'{"schema":"nexus.federated-context-supplement/v1",'+raw[1:]
        with self.assertRaises(ValueError):
            rag_advice(self.context,self.task,changed,digest,self.snapshot,self.pins,self.docs,self.bindings,self.claims)

    def test_actual_existing_model_scoring_no_decision_change(self):
        deterministic=self.run_advice()
        out=self.run_advice(model=True)
        self.assertEqual([(x["verdict"],x["citations"]) for x in out["claims"]],
                         [(x["verdict"],x["citations"]) for x in deterministic["claims"]])
        e=out["encoderProvenance"]
        self.assertEqual(e["modelSha256"],MODEL_PIN);self.assertEqual(e["rankerInvocations"],2)
        self.assertEqual(e["failedInvocations"],0);self.assertEqual(e["status"],"scored_verified_spans")
        self.assertEqual([i["spanCount"] for i in e["inputs"]],[1,1])
        self.assertEqual(e["role"],"ordering_only")
        self.assertFalse(out["productionEligible"])


    def test_joined_verification_abstains_without_independently_reviewed_calibration(self):
        from portfolio_decision_verifier import claim_digest
        baseline=self.run_advice()
        # Hypothetical model proposal for a fixture; not a real decision model.
        proposal={"id":"kind","claimSha256":claim_digest(self.context,self.claims[0]),
                  "modelSha256":MODEL_PIN,"verdict":"supported",
                  "probabilities":{"supported":1.0,"contradicted":0.0,"unknown":0.0},
                  "citations":baseline["claims"][0]["citations"]}
        decision={"decision_proposals":[proposal],"decision_model_sha256":MODEL_PIN}
        out=self.run_advice(model=True,decision=decision)
        self.assertEqual(out["encoderProvenance"]["role"],"ordering_only")
        joined=out["decisionVerification"]
        self.assertEqual(joined["threshold"],1.01)
        self.assertEqual(joined["claims"][0]["reason"],"calibration_threshold")
        self.assertTrue(all(c["verdict"]=="abstain" for c in joined["claims"]))
        self.assertFalse(joined["productionEligible"])
        self.assertEqual(joined["authorization"],"none")
        # The verifier must not lose the RAG unresolved required binding.
        missing=replace(self.bindings[0],revision="d"*40)
        out=self.run_advice(bindings=[self.bindings[0],missing],claims=self.claims[:1],
                            decision=decision,model=True)
        self.assertEqual(out["encoderProvenance"]["rankerInvocations"],0)
        self.assertEqual(out["decisionVerification"]["claims"][0]["reason"],"incomplete_bound_scope")
        self.assertEqual(out["decisionVerification"]["claims"][0]["verdict"],"abstain")
        with self.assertRaises(ValueError):
            self.run_advice(decision={"decision_model_sha256":MODEL_PIN})

if __name__ == "__main__": unittest.main()

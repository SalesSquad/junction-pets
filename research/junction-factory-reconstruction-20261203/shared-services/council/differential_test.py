import importlib.util, sys, unittest
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE=Path(__file__).parent
sys.path.insert(0, str(HERE))
from candidate_v1 import decode_chain, apply_authorized_step, review, ContractError
sys.path.insert(0, str(HERE.parents[3]/"services/council"))
from council.bridge import handoffs_from_v1
from council.core import Caller, InvalidRun

NOW=datetime(2026,12,3,12,0,0,tzinfo=timezone.utc)
def z(d): return d.isoformat(timespec="milliseconds").replace("+00:00","Z")
def fixtures():
    base={"schemaVersion":"pet-collaboration.v1","kind":"request","conversationId":"conversation.demo",
      "tenantId":"tenant.demo","capabilityId":"review","authorityRef":"host.auth","sourceSha":"b"*40,
      "requestedEffect":"read","createdAt":z(NOW-timedelta(seconds=1)),"expiresAt":z(NOW+timedelta(minutes=4)),
      "context":{"ref":"host.context","digest":"sha256:"+"a"*64,"dataClass":"synthetic"},
      "budget":{"maxTokens":500,"maxDepth":2}}
    a=base|{"requestId":"request.one","actorPetId":"pet.alpha","recipientPetId":"pet.beta","depth":0}
    b=base|{"requestId":"request.two","actorPetId":"pet.beta","recipientPetId":"pet.gamma","depth":1,"parentRequestId":"request.one"}
    return [a,b]

class Differential(unittest.TestCase):
    def test_original_and_candidate_accept_frozen_chain(self):
        req=fixtures(); caller=Caller("tenant.demo","user.demo","pet.alpha")
        self.assertEqual(len(handoffs_from_v1(caller,req,now=NOW)),2)
        self.assertEqual(decode_chain({"tenantId":"tenant.demo","activePet":"pet.alpha"},req,NOW)["phase"],"reserved")
    def test_mutations_fail_both(self):
        for mutate in (lambda r:r[1].update(sourceSha="c"*40), lambda r:r[1]["context"].update(dataClass="private"), lambda r:r[1].update(parentRequestId="wrong.parent")):
            req=fixtures(); mutate(req)
            with self.assertRaises(InvalidRun): handoffs_from_v1(Caller("tenant.demo","user.demo","pet.alpha"),req,now=NOW)
            with self.assertRaises(ContractError): decode_chain({"tenantId":"tenant.demo","activePet":"pet.alpha"},req,NOW)
    def test_state_and_decision_boundaries(self):
        s=decode_chain({"tenantId":"tenant.demo","activePet":"pet.alpha"},fixtures(),NOW)
        d={"allowed":True, **{k:s["requests"][0][k] for k in ("tenantId","requestId","actorPetId","recipientPetId","capabilityId","sourceSha")}}
        s=apply_authorized_step(s,d,{"artifact":"one"})
        with self.assertRaises(ContractError): apply_authorized_step(s,d,{})
        d={"allowed":True, **{k:s["requests"][1][k] for k in ("tenantId","requestId","actorPetId","recipientPetId","capabilityId","sourceSha")}}
        self.assertEqual(review(apply_authorized_step(s,d,{"artifact":"two"}),True)["phase"],"complete")

if __name__=="__main__": unittest.main()

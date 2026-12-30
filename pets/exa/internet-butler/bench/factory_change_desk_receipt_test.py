import unittest
from factory_change_desk_receipt import *

D="a"*64; B="b"*64
command0={"type":"signal.create","id":D,"title":"Review","detail":"exact","source":"Butler Change Desk","urgency":"normal"}
def dossier(**updates):
    x={"schema":"butler.owned-change-desk/v1","scope":"declared_toolchain_only","status":"review_required",
       "runtimeVerified":False,"consumerReceived":False,"externalActionExecuted":False,"defaultChangeAsserted":False,
       "publisherBytesAuthenticated":False,"gitMembershipVerifiedByThisTool":False,"networkCalls":0,"providerCalls":0,"modelCalls":0,
       "draft":{"command":dict(command0),"consumerContract":CONTRACT,"requiresEditorAuthorization":True,"automaticDelivery":False}}
    x.update(updates);return dict(x,receiptDigest=sha(canonical(x)))
def fixture(doc=None):
    doc=doc or dossier();p=doc["receiptDigest"];command=prepare(doc,p)
    original={"request_id":D,"committed_revision":1,"product":"signal-board","replayed":False}
    replay=dict(original,replayed=True)
    item={k:command[k] for k in ("id","title","detail","source","urgency")};item.update(status="inbox",voters=[])
    return [doc,p,B,replay,original,1,item,(1,"signal.create",D,D)]
class ReceiptTests(unittest.TestCase):
    def test_exact_typed_receive_and_digest(self):
        r=receiver_receipt(*fixture());expected=r.pop("receiptSha256")
        self.assertEqual(sha(canonical(r)),expected)
        self.assertFalse(r["productionVerified"]);self.assertFalse(r["executionAuthorized"])
        self.assertEqual(r["factorySourceBinding"],"unobserved")
        pinned=receiver_receipt(*fixture(),factory_source="1"*40)
        self.assertEqual(pinned["factorySourceRevision"],"1"*40);self.assertFalse(pinned["factorySourceVerifiedByThisTool"])
        with self.assertRaises(ValueError):receiver_receipt(*fixture(),factory_source="main")
    def test_bad_dossier_pin_or_authority(self):
        with self.assertRaises(ValueError):prepare(dossier(),"c"*64)
        for flag in ("runtimeVerified","consumerReceived","externalActionExecuted","defaultChangeAsserted","publisherBytesAuthenticated","gitMembershipVerifiedByThisTool"):
            x=dossier(**{flag:True})
            with self.assertRaises(ValueError):prepare(x,x["receiptDigest"])
    def test_wrong_contract_or_command_refuses(self):
        for ch in ({"consumerContract":"https://other.invalid"},{"automaticDelivery":True},{"requiresEditorAuthorization":False},{"command":dict(command0,type="signal.move")}):
            x=dossier(draft=dict(dossier()["draft"],**ch))
            with self.assertRaises(ValueError):prepare(x,x["receiptDigest"])
    def test_full_readback_not_substring(self):
        args=fixture();args[6]["detail"]+=" unrelated"
        with self.assertRaises(ValueError):receiver_receipt(*args)
        args=fixture();args[6]["urgency"]="high"
        with self.assertRaises(ValueError):receiver_receipt(*args)
    def test_receipt_identity_replay_and_event(self):
        for index,key,value in ((3,"replayed",False),(4,"request_id","c"*64),(3,"product","other"),(4,"committed_revision",True)):
            args=fixture();args[index][key]=value
            with self.assertRaises(ValueError):receiver_receipt(*args)
        args=fixture();args[7]=(1,"signal.create",D,"c"*64)
        with self.assertRaises(ValueError):receiver_receipt(*args)
    def test_invalid_binary_and_revision(self):
        args=fixture();args[2]="bad"
        with self.assertRaises(ValueError):receiver_receipt(*args)
        args=fixture();args[5]=True
        with self.assertRaises(ValueError):receiver_receipt(*args)
if __name__=="__main__":unittest.main()

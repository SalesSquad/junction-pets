"""Strict owner-local Change Desk receiver evidence. No external actions."""
import hashlib
import json
import re

CONTRACT="https://github.com/SalesSquad/factory/blob/1cea98606f1d539ef4a374c81c114c7089240cfa/factory/ir/examples/signal-board.ir.json"
IR_BLOB="39443a25c3c1663dc3c12a238a6e00052c1a3c81"

def canonical(x):
    return json.dumps(x, sort_keys=True, ensure_ascii=False, separators=(",",":"), allow_nan=False).encode()
def sha(x): return hashlib.sha256(x).hexdigest()
def need(x,reason):
    if not x: raise ValueError(reason)
def exact(x,keys):return isinstance(x,dict) and set(x)==set(keys.split(","))
def digest(x,n=64): return isinstance(x,str) and re.fullmatch(r"[a-f0-9]{"+str(n)+"}",x) is not None and x!="0"*n

def prepare(doc, expected):
    need(isinstance(doc,dict) and digest(expected) and doc.get("receiptDigest")==expected,"dossier pin")
    need(sha(canonical({k:v for k,v in doc.items() if k!="receiptDigest"}))==expected,"dossier bytes")
    need(doc.get("schema")=="butler.owned-change-desk/v1" and doc.get("scope")=="declared_toolchain_only" and doc.get("status")=="review_required","dossier scope")
    for flag in ("runtimeVerified","consumerReceived","externalActionExecuted","defaultChangeAsserted","publisherBytesAuthenticated","gitMembershipVerifiedByThisTool"):
        need(doc.get(flag) is False,"dossier authority")
    need(all(type(doc.get(k)) is int and doc[k]==0 for k in ("networkCalls","providerCalls","modelCalls")),"dossier calls")
    draft=doc.get("draft")
    need(exact(draft,"command,consumerContract,requiresEditorAuthorization,automaticDelivery") and draft["consumerContract"]==CONTRACT and draft["requiresEditorAuthorization"] is True and draft["automaticDelivery"] is False,"draft contract")
    command=draft["command"]
    need(exact(command,"type,id,title,detail,source,urgency") and command["type"]=="signal.create" and digest(command["id"]) and command["source"]=="Butler Change Desk" and command["urgency"]=="normal","signal contract")
    need(isinstance(command["title"],str) and 1<=len(command["title"])<=160 and isinstance(command["detail"],str) and "\nButler dossier SHA-256:" not in command["detail"],"signal text")
    command=dict(command,detail=command["detail"]+"\nButler dossier SHA-256: "+expected)
    need(len(command["detail"])<=4000,"signal detail bounds")
    return command

def receiver_receipt(doc, expected, binary_digest, readback, committed, state_revision, item, event, factory_source=None):
    """Project separately observed exact local commit and replay; never verify hosting."""
    command=prepare(doc,expected)
    need(digest(binary_digest),"binary pin")
    need(factory_source is None or digest(factory_source,40),"Factory source pin")
    for value,flag in ((committed,False),(readback,True)):
        need(exact(value,"request_id,committed_revision,product,replayed") and value["request_id"]==command["id"] and type(value["committed_revision"]) is int and value["committed_revision"]==1 and value["product"]=="signal-board" and value["replayed"] is flag,"Factory receipt identity")
    need(type(state_revision) is int and state_revision==1 and isinstance(item,dict) and all(item.get(k)==command[k] for k in ("id","title","detail","source","urgency")) and item.get("status")=="inbox" and item.get("voters")==[],"independent signal readback")
    need(list(event)==[1,"signal.create",command["id"],command["id"]] and type(event[0]) is int,"event identity")
    out={"schema":"butler.factory-isolated-receiver-evidence/v1","scope":"owner-local-http-and-sqlite",
        "dossierSha256":expected,"factoryContract":CONTRACT,"factoryIrBlobSha1":IR_BLOB,
        "factoryBinarySha256":binary_digest,"factorySourceRevision":factory_source,
        "factorySourceBinding":"caller-pinned" if factory_source else "unobserved",
        "factorySourceVerifiedByThisTool":False,"requestId":command["id"],
        "commandSha256":sha(canonical(command)),"commitReceiptSha256":sha(canonical(committed)),
        "replayReceiptSha256":sha(canonical(readback)),
        "signalReadbackSha256":sha(canonical({"revision":state_revision,"item":{k:item[k] for k in ("id","title","detail","source","urgency","status","voters")}})),
        "eventSha256":sha(canonical(list(event))),"committedRevision":1,
        "receiverAcceptedInIsolatedRun":True,"productionVerified":False,"executionAuthorized":False,
        "independentProviderVerified":False}
    return dict(out,receiptSha256=sha(canonical(out)))

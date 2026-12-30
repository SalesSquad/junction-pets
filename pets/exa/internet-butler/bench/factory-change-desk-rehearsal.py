"""Owner-local proof harness: existing Factory HTTP and disposable SQLite only."""
import contextlib, hashlib, http.client, json, os, re, secrets, socket, subprocess, sys
import sqlite3, tempfile, time
from pathlib import Path
from factory_change_desk_receipt import prepare, receiver_receipt

# The original harness uses assert for its negative and integrity gates.
if not __debug__:
    sys.exit('optimized Python disables required acceptance checks')

def canonical(x):
    return json.dumps(x, sort_keys=True, ensure_ascii=False, separators=(",",":")).encode()
def sha(x): return hashlib.sha256(x).hexdigest()

if len(sys.argv) not in (5,6):
    sys.exit("usage: factory-rehearsal.py <owner-local binary> <binary sha256> <Butler dossier.json> <dossier digest> [independently pinned Factory source SHA]")
factory_source=sys.argv[5] if len(sys.argv)==6 else None
if factory_source is not None and (not re.fullmatch(r"[a-f0-9]{40}",factory_source) or factory_source=="0"*40):
    sys.exit("invalid Factory source pin")
binary=Path(sys.argv[1]).resolve(strict=True)
binary_digest=sys.argv[2]
assert binary.is_file() and re.fullmatch(r"[a-f0-9]{64}",binary_digest)
with binary.open("rb") as f:
    assert hashlib.file_digest(f,"sha256").hexdigest()==binary_digest
docfile=Path(sys.argv[3])
assert docfile.is_file() and 0<docfile.stat().st_size<=262144
doc=json.loads(docfile.read_bytes())
receipt=doc["receiptDigest"]
assert receipt==sys.argv[4]
assert re.fullmatch(r"[a-f0-9]{64}",receipt)
assert sha(canonical({k:v for k,v in doc.items() if k!="receiptDigest"}))==receipt
command=prepare(doc,receipt)
editor,viewer,renewed=secrets.token_hex(32),secrets.token_hex(32),secrets.token_hex(32)
checks=[]

def check(name,passed):
    assert passed, name
    checks.append(name);print(f"PASS {name}",flush=True)

with tempfile.TemporaryDirectory(prefix="butler-factory-rehearsal-") as directory:
    work=Path(directory)
    (work/"butler-change-desk-rehearsal").mkdir()
    (work/"butler-change-desk-rehearsal"/"index.html").write_text("<!doctype html><title>Local acceptance</title>")
    with contextlib.closing(socket.socket()) as s:
        s.bind(("127.0.0.1",0)); port=s.getsockname()[1]

    def request(method,path,token=None,payload=None,discard=False):
        assert path in ("/api/state","/api/command","/api/meta","/readyz")
        headers={"Connection":"close"}
        if token is not None: headers["Authorization"]="Bearer "+token
        body=None
        if payload is not None:
            headers["Content-Type"]="application/json"
            body=canonical(payload)
        with contextlib.closing(http.client.HTTPConnection("127.0.0.1",port,timeout=3)) as c:
            c.request(method,path,body=body,headers=headers)
            response=c.getresponse()
            if discard:
                # The test fault boundary sees successful delivery and drops
                # all acknowledgment bytes before the submitting client learns it.
                assert response.status==200, response.status
                return None
            raw=response.read(256*1024)
            return response.status,json.loads(raw)

    @contextlib.contextmanager
    def server(token):
        # Pass only fixture credentials, never inherit cloud DSNs or OIDC.
        env={"PATH":os.environ["PATH"],"FACTORY_MODE":"local","FACTORY_TOKEN":token,
             "FACTORY_VIEWER_TOKEN":viewer,"RUST_LOG":"warn"}
        with (work/"factory.log").open("ab") as log:
            p=subprocess.Popen([str(binary),"--product","signal-board","--app-id","butler-change-desk-rehearsal",
              "--port",str(port),"--db",str(work/"isolated.sqlite"),"--web-root",str(work)],env=env,stdout=log,stderr=log)
            try:
                for _ in range(120):
                    if p.poll() is not None: raise RuntimeError(f"Factory exited: {p.returncode}; inspect fixture log")
                    try:
                        if request("GET","/readyz")[0]==200: break
                    except OSError: pass
                    time.sleep(.025)
                else: raise RuntimeError("local Factory readiness timeout")
                meta=request("GET","/api/meta")[1]
                assert meta["mode"]=="local-only" and meta["product"]=="signal-board" and meta["app_id"]=="butler-change-desk-rehearsal"
                yield p
            finally:
                if p.poll() is None:p.terminate()
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:p.kill();p.wait(timeout=5)

    def state():
        status,body=request("GET","/api/state",viewer)
        assert status==200, (status,body)
        return body

    def items(body):
        candidate=body.get("state",body)
        if "items" in candidate: return candidate["items"]
        if candidate.get("product")=="signal-board" and isinstance(candidate.get("data"),dict):
            return candidate["data"]["items"]
        for v in candidate.values():
            if isinstance(v,dict) and "items" in v:return v["items"]
        raise AssertionError("unrecognized Factory Signal state")

    envelope={"request_id":command["id"],"expected_revision":0,"command":command}
    with server(editor) as original:
        check("separate viewer sees empty revision 0",state()["revision"]==0 and not items(state()))
        check("no actor cannot submit",request("POST","/api/command",None,envelope)[0]==401)
        check("viewer cannot submit",request("POST","/api/command",viewer,envelope)[0]==403)
        check("denied requests do not create an item",state()["revision"]==0 and not items(state()))
        request("POST","/api/command",editor,envelope,discard=True)
        for _ in range(80):
            value=state()
            if value["revision"]==1:break
            time.sleep(.025)
        check("commit survives client response loss",value["revision"]==1 and len(items(value))==1)
        check("viewer reads exact draft ID and dossier digest",all(items(value)[0].get(k)==command[k] for k in ("id","title","detail","source","urgency")))
        original.kill()
        check("original Factory process stopped abruptly",original.wait(timeout=5)<0)
    with server(renewed):
        check("restart retains the same item and revision",state()["revision"]==1 and len(items(state()))==1)
        check("rotated editor token can no longer admit writes",request("POST","/api/command",editor,envelope)[0]==401)
        status,readback=request("POST","/api/command",renewed,envelope)
        check("original exact intent returns original committed receipt",status==200 and readback["request_id"]==command["id"] and readback["committed_revision"]==1 and readback["replayed"] is True)
        altered=dict(envelope,command=dict(command,detail=command["detail"]+"\nchanged"))
        check("same request ID with changed bytes conflicts",request("POST","/api/command",renewed,altered)[0]==409)
        final=state()
        check("no extra signal and no revision advance",final["revision"]==1 and len(items(final))==1)
    with contextlib.closing(sqlite3.connect((work/"isolated.sqlite").as_uri()+"?mode=ro",uri=True)) as db:
        rr=db.execute("select actor,request_id,response_json from receipts").fetchall()
        ev=db.execute("select revision,event_kind,entity_id,request_id from outbox").fetchall()
        check("separate SQLite reader sees exactly one committed receipt and event",
              len(rr)==1 and rr[0][1]==command["id"] and json.loads(rr[0][2])["committed_revision"]==1 and
              ev==[(1,"signal.create",command["id"],command["id"])])
        typed=receiver_receipt(doc,receipt,binary_digest,readback,json.loads(rr[0][2]),final["revision"],items(final)[0],ev[0],factory_source)
    print(json.dumps({"typedReceiverEvidence":typed,"checks":len(checks),"mode":"owner-local HTTP + SQLite","dossierSha256":receipt,"signalId":command["id"],"factoryReceipt":readback,"factoryBinarySha256":binary_digest,
                      "receiverAcceptedInIsolatedRun":True,"productionVerified":False},sort_keys=True))

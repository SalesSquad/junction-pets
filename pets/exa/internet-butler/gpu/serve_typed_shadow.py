#!/usr/bin/env python3
"""Owner-local shadow HTTP API. Loopback only, bearer required, no body logging."""
import argparse, hmac, json, os
from http.server import BaseHTTPRequestHandler, HTTPServer
from typed_shadow import EncoderBackend,analyze,SCHEMA
MAX_BODY=512*1024
def main():
    a=argparse.ArgumentParser()
    a.add_argument("--encoder",required=True);a.add_argument("--encoder-sha256",required=True)
    a.add_argument("--gemma-dir");a.add_argument("--gemma-manifest");a.add_argument("--gemma-manifest-sha256")
    a.add_argument("--contract-retriever-dir");a.add_argument("--contract-retriever-sha256");a.add_argument("--contract-model");a.add_argument("--contract-model-sha256")
    a.add_argument("--port",type=int,default=8792);args=a.parse_args()
    secret=os.environ.get("BUTLER_SHADOW_TOKEN","")
    if len(secret)<32:raise SystemExit("explicit local shadow token (32+ chars) required")
    backends=[EncoderBackend(args.encoder,args.encoder_sha256)]
    if any([args.gemma_dir,args.gemma_manifest,args.gemma_manifest_sha256]):
        if not all([args.gemma_dir,args.gemma_manifest,args.gemma_manifest_sha256]):raise SystemExit("exact verified Gemma manifest required")
        from gemma_verbalizer import GemmaBackend
        backends.append(GemmaBackend(args.gemma_dir,args.gemma_manifest,args.gemma_manifest_sha256))
    contract=None
    contract_args=[args.contract_retriever_dir,args.contract_retriever_sha256,args.contract_model,args.contract_model_sha256]
    if any(contract_args):
        if not all(contract_args):raise SystemExit("complete pinned contract pipeline required")
        from contract_shadow import ContractShadow
        contract=ContractShadow(*contract_args)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def send_json(self,status,payload):
            b=json.dumps(payload,allow_nan=False).encode()
            self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(b)));self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(b)
        def authorized(self):
            return hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+secret)
        def do_GET(self):
            if not self.authorized():return self.send_json(401,{"error":"unauthorized"})
            if self.path!="/health":return self.send_json(404,{"error":"not found"})
            self.send_json(200,{"ok":True,"schema":SCHEMA,"productionEligible":False,"backends":[{"id":b.id,"sha256":b.sha256} for b in backends],"contractShadow":None if contract is None else {"modelSha256":contract.model_sha,"retrieverSha256":contract.retriever_sha}})
        def do_POST(self):
            if not self.authorized():return self.send_json(401,{"error":"unauthorized"})
            if self.path not in ("/v1/shadow-decisions","/v1/shadow-contract") or (self.path=="/v1/shadow-contract" and contract is None):return self.send_json(404,{"error":"not found"})
            try:
                self.connection.settimeout(10)
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=MAX_BODY:return self.send_json(413,{"error":"body limit"})
                req=json.loads(self.rfile.read(n))
                self.send_json(200,contract.analyze(req) if self.path=="/v1/shadow-contract" else analyze(req,backends))
            except (ValueError,TypeError,KeyError):self.send_json(400,{"error":"invalid request"})
            except Exception:self.send_json(500,{"error":"shadow failure"})
    HTTPServer(("127.0.0.1",args.port),Handler).serve_forever()
if __name__=="__main__":main()

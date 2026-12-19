#!/usr/bin/env bash
# Read-only selective hybrid diagnostic. This gate was rejected for poor recall.
# No production changes, provider inference, dispatch, or authority claims.
# Owner freeze: SalesSquad/agents PR 2110 comment 7876323940.
set -eu
CAT="${BUTLER_PORTABLE_CATALOG:-/mnt/conductor-ci-build/dot/mail-pr83-pinned-inputs-3e65290b89ba-20261212/inputs/portable-toolchain-catalog-v2.json}"
NODE="${BUTLER_PINNED_NODE:-/mnt/conductor-ci-build/dot/node-toolchains/compat/node-24.22.3/bin/node}"
printf '%s  %s\n' 5d09f6475dcc32c3d37d5dd999684d72d00ecfbc1124071ff8eedd38416ac5a5 "$CAT" | sha256sum -c
printf '%s  %s\n' a7ec1b37e6ff9d187e4198c5b6df9a4eb1c74dd31804fb3bac55cc4ceca1ac01 "$NODE" | sha256sum -c
git rev-parse HEAD HEAD^{tree}
ROOT="$(git rev-parse --show-toplevel)"
SCRATCH="$(mktemp -d)"
trap 'rm -rf -- "$SCRATCH"' EXIT
cp -R -- "$ROOT/pets/exa/internet-butler/src" "$SCRATCH/src"
cd "$SCRATCH"
cat > .signal-hybrid.mjs <<'EVALJS'
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {technicalDocumentRank as original,reciprocalRankFusion} from "./src/memory/ranking.ts";
import assert from "node:assert/strict";
const anchors=[["src/lib/citations.ts","ca36e501ad72b4884a95cd8d0303e1d5da09056b"],["src/lib/localModel.ts","d6768e69e2cfbf3ab7fdb36ad84004d16a4022b7"],["src/lib/offline.ts","b1a21b484f3256b0b71f663c691d0a972a59a8d5"],["src/lib/store.ts","14eb17f3cc8dc51b20603274bdc02348add5b3b4"],["src/warrant/graph.ts","e6f03a2310417dfc753ceea75187bca6a8d29fad"],["src/warrant/pointInTime.ts","218c7b5a53545c9b6caebb08a1dd5314010b59f5"],["src/warrant/queries.ts","01a0320ce5ad738df1f5aba45c0ab04425712144"],["src/warrant/sources.ts","a4114e18727f9b1df2d2661f6cfdcfb9829db1d9"],["src/warrant/lanes.ts","427bd02414165324ba04f33d85d3d91988637620"]],cases=[["F1","fi","Millä toiminnolla merkitään sepitetyt viitteet, jos ne eivät vastaa lähteitä?","src/lib/citations.ts","export function markFabricated"],["F2","fi","Missä määritellään selaimessa käytettävä paikallinen kielimalli ja sen kutsut?","src/lib/localModel.ts","export class LocalModel"],["F3","fi","Missä kerätään lähtötiedot dokumentista ilman kielimallikutsua?","src/lib/offline.ts","export function extractFactsDeterministic"],["F4","fi","Mikä poistaa sovelluksen paikallisesti tallennetut tiedot?","src/lib/store.ts","export async function wipeLocalData"],["F5","fi","Mistä löytyvät kaavion solmujen riippuvuuksien laskenta ja tulosten arviointi?","src/warrant/graph.ts","export function evaluate("],["F6","fi","Mikä rakentaa virallisen säädöslinkin tietylle päivälle?","src/warrant/pointInTime.ts","export function pointInTimeUrl"],["F7","fi","Mikä tekee lähtöoletuksesta lähdeviitehaun kyselyt?","src/warrant/queries.ts","export function citationQueries"],["F8","fi","Mikä erottaa lähdetekstistä määrät ja niiden yksiköt?","src/warrant/lanes.ts","export function extractQuantities"],["E1","en","markFabricated","src/lib/citations.ts","export function markFabricated"],["E2","en","wipeLocalData","src/lib/store.ts","export async function wipeLocalData"],["E3","en","pointInTimeUrl","src/warrant/pointInTime.ts","export function pointInTimeUrl"],["E4","en","citationQueries","src/warrant/queries.ts","export function citationQueries"],["N1","fi","Missä tämä koodi hakee työntekijän nykyisen palkan kirjanpidosta?",null,null],["N2","fi","Missä tämän viikon muuttuneet pilvipalveluhinnat päivitetään?",null,null],["N3","en","Which function provisions the current production cluster?",null,null],["N4","en","Which file renders our current checkout receipt email?",null,null]];
const spans=[],lines={};
for(const [file,git] of anchors){
 const b=readFileSync(file);
 assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),git);
 const s=b.toString("utf8").split("\n").slice(0,150); lines[file]=s;
 for(let start=0;start<s.length;start+=16){
   let end=start;
   let selected=[];
   for(const l of s.slice(start,start+22)){if(Array.from([...selected,l].join("\n")).length>1650)break; selected.push(l);end++;}
   if(selected.length&&selected.some(l=>l.trim()))spans.push({id:file+":"+String(start+1)+"-"+end,file,start:start+1,end,text:selected.join("\n")});
 }
}
const by=new Map(spans.map(x=>[x.id,x]));
const x=cases.map(([id,loc,q,file,anchor])=>{
 const hit=file===null?[]:lines[file].flatMap((l,i)=>l.startsWith(anchor)?[i+1]:[]);
 assert.equal(hit.length,file===null?0:1,id);
 if(hit.length)assert.ok(spans.some(s=>s.file===file&&s.start<=hit[0]&&s.end>=hit[0]),id);
 const r=original(q,spans,loc);
 return {id,loc,q,file,line:hit[0]??null,rank:r.rankedIds.slice(0,10),decision:r.discovery};
});
if(process.argv[2]==="prepare"){writeFileSync("hybrid-input.json",JSON.stringify({spans,cases:x.map(({id,q})=>[id,q])}));writeFileSync("hybrid-baseline.json",JSON.stringify(x));}
else{
 const baseline=JSON.parse(readFileSync("hybrid-baseline.json")), ml=JSON.parse(readFileSync("hybrid-dense.json"));
 assert.deepEqual(x,baseline);
 const hit=(r,ids)=>r.file!==null && ids.slice(0,3).some(id=>{const s=by.get(id);return s.file===r.file&&s.start<=r.line&&s.end>=r.line});
 const rows=baseline.map(r=>{
  const scored=ml.ranks[r.id];
  assert.ok(scored.every(([id,n])=>by.has(id)&&Number.isFinite(n)));
  const dense=scored.map(([id])=>id);
  const scope=by.get(dense[0])?.file;
  const lexicalFiles=new Set(r.rank.slice(0,3).map(id=>by.get(id)?.file));
  const other=scored.find(([id])=>by.get(id).file!==scope);
  const marge=other?scored[0][1]-other[1]:null;
  const eligible=r.loc==="fi"&&r.decision.state!=="candidate"&&scope&&lexicalFiles.has(scope)&&scored[0][1]>=0.78&&marge!==null&&marge>=0.015;
  // Admit only source-checked passages from the independently matched file.
  const proposals=eligible?scored.filter(([id,n])=>by.get(id).file===scope&&n>=0.78).map(([id])=>id).filter(id=>!r.rank.slice(0,3).includes(id)).slice(0,2):[];
  const gated=[...new Set([...proposals,...r.rank])]; 
  const adopt=r.loc==="fi"&&r.decision.state!=="candidate";
  const fused=reciprocalRankFusion([r.rank,dense]).map(([id])=>id);
  const selected=adopt?fused:r.rank;
  return {id:r.id,locale:r.loc,file:r.file,line:r.line,inc:hit(r,r.rank),dense:hit(r,dense),hybrid:hit(r,selected),gate:hit(r,gated),gateHints:proposals,margin:marge,
    receiverProposal:adopt,baseDecision:r.decision.state,changedDecision:false,addedUnverified:r.file===null?selected.slice(0,3).filter(id=>!r.rank.slice(0,3).includes(id)).length:null,
    primary:selected[0]??null};
 });
 const byLocale=Object.fromEntries(["fi","en"].map(l=>{const y=rows.filter(r=>r.locale===l&&r.file);return [l,{n:y.length,inc:y.filter(x=>x.inc).length,dense:y.filter(x=>x.dense).length,hybrid:y.filter(x=>x.hybrid).length,gate:y.filter(x=>x.gate).length}]}));
 console.log(JSON.stringify({spans:spans.length,files:anchors.length,byLocale,unknown:rows.filter(r=>!r.file).map(r=>[r.id,r.baseDecision,r.addedUnverified,r.gateHints.length]),ml:ml.timing,rows}));
}
EVALJS
"$NODE" --disable-warning=ExperimentalWarning .signal-hybrid.mjs prepare
mkdir -p site-pins
python3 -B - <<'PIN_WHEELS'
import concurrent.futures, hashlib, io, json, pathlib, urllib.request, zipfile
wheels=[["onnxruntime-1.22.0-cp312-cp312-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl","https://files.pythonhosted.org/packages/8c/60/16d219b8868cc8e8e51a68519873bdb9f5f24af080b62e917a13fff9989b/onnxruntime-1.22.0-cp312-cp312-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl","6964a975731afc19dc3418fad8d4e08c48920144ff590149429a5ebe0d15fb3c"],["numpy-2.2.6-cp312-cp312-manylinux_2_17_x86_64.manylinux2014_x86_64.whl","https://files.pythonhosted.org/packages/8c/3d/1e1db36cfd41f895d266b103df00ca5b3cbe965184df824dec5c08c6b803/numpy-2.2.6-cp312-cp312-manylinux_2_17_x86_64.manylinux2014_x86_64.whl","fd83c01228a688733f1ded5201c678f0c53ecc1006ffbc404db9f7a899ac6249"],["tokenizers-0.22.0-cp39-abi3-manylinux_2_17_x86_64.manylinux2014_x86_64.whl","https://files.pythonhosted.org/packages/d4/61/aeab3402c26874b74bb67a7f2c4b569dde29b51032c5384db592e7b216f4/tokenizers-0.22.0-cp39-abi3-manylinux_2_17_x86_64.manylinux2014_x86_64.whl","a89264e26f63c449d8cded9061adea7b5de53ba2346fc7e87311f7e4117c1cc8"],["packaging-25.0-py3-none-any.whl","https://files.pythonhosted.org/packages/20/12/38679034af332785aac8774540895e234f4d07f7545804097de4b666afd8/packaging-25.0-py3-none-any.whl","29572ef2b1f17581046b3a2227d5c611fb25ec70ca1ba8554b24b0e69331a484"],["protobuf-6.31.1-cp39-abi3-manylinux2014_x86_64.whl","https://files.pythonhosted.org/packages/fa/b1/b59d405d64d31999244643d88c45c8241c58f17cc887e73bcb90602327f8/protobuf-6.31.1-cp39-abi3-manylinux2014_x86_64.whl","4ee898bf66f7a8b0bd21bce523814e6fbd8c6add948045ce958b73af7e8878c6"],["flatbuffers-25.2.10-py2.py3-none-any.whl","https://files.pythonhosted.org/packages/b8/25/155f9f080d5e4bc0082edfda032ea2bc2b8fab3f4d25d46c1e9dd22a1a89/flatbuffers-25.2.10-py2.py3-none-any.whl","ebba5f4d5ea615af3f7fd70fc310636fbb2bbd1f566ac0a23d98dd412de50051"],["coloredlogs-15.0.1-py2.py3-none-any.whl","https://files.pythonhosted.org/packages/a7/06/3d6badcf13db419e25b07041d9c7b4a2c331d3f4e7134445ec5df57714cd/coloredlogs-15.0.1-py2.py3-none-any.whl","612ee75c546f53e92e70049c9dbfcc18c935a2b9a53b66085ce9ef6a6e5c0934"],["humanfriendly-10.0-py2.py3-none-any.whl","https://files.pythonhosted.org/packages/f0/0f/310fb31e39e2d734ccaa2c0fb981ee41f7bd5056ce9bc29b2248bd569169/humanfriendly-10.0-py2.py3-none-any.whl","1697e1a8a8f550fd43c2865cd84542fc175a61dcb779b6fee18cf6b6ccba1477"],["sympy-1.14.0-py3-none-any.whl","https://files.pythonhosted.org/packages/a2/09/77d55d46fd61b4a135c444fc97158ef34a095e5681d0a6c10b75bf356191/sympy-1.14.0-py3-none-any.whl","e091cc3e99d2141a0ba2847328f5479b05d94a6635cb96148ccb3f34671bd8f5"],["mpmath-1.3.0-py3-none-any.whl","https://files.pythonhosted.org/packages/43/e3/7d92a15f894aa0c9c4b49b8ee9ac9850d6e63b03c9c32c0367a13ae62209/mpmath-1.3.0-py3-none-any.whl","a0b2b9fe80bbcd81a6647ff13108738cfb482d481d826cc0e02f5b35e5c88d2c"]]
def fetch(x):
 name,url,expected=x
 if not url.startswith("https://files.pythonhosted.org/packages/"): raise ValueError("origin")
 with urllib.request.urlopen(url,timeout=25) as f:
  if not f.geturl().startswith("https://files.pythonhosted.org/packages/"): raise ValueError("redirect")
  raw=f.read(40*1024*1024+1)
 if len(raw)>40*1024*1024 or hashlib.sha256(raw).hexdigest()!=expected: raise ValueError(name)
 return name,raw
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
 for name,wheel in pool.map(fetch,wheels):
  with zipfile.ZipFile(io.BytesIO(wheel)) as z:
   for item in z.infolist():
    p=pathlib.PurePosixPath(item.filename)
    if p.is_absolute() or '..' in p.parts or item.file_size>120*1024*1024: raise ValueError("wheel layout")
    if item.is_dir() or p.parts[0].endswith(".data"): continue
    dest=pathlib.Path("site-pins")/p
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(z.read(item))
  print(name,flush=True)

PIN_WHEELS
M=https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/onnx
curl -fSsL --proto-redir =https --max-time 120 --max-filesize 480000000 "$M/model.onnx" -o model.onnx
curl -fSsL --proto-redir =https --max-time 30 --max-filesize 18000000 "$M/tokenizer.json" -o tokenizer.json
printf '%s  %s\n' ca456c06b3a9505ddfd9131408916dd79290368331e7d76bb621f1cba6bc8665 model.onnx 0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39 tokenizer.json | sha256sum -c
HF_HUB_OFFLINE=1 TOKENIZERS_PARALLELISM=false python3 -IB - <<'RUN_ML'
import json,os,sys,time
sys.path.insert(0,os.path.abspath("site-pins"))
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
data=json.load(open("hybrid-input.json")); docs=data["spans"]; cases=data["cases"]
t=Tokenizer.from_file("tokenizer.json");t.enable_truncation(max_length=512);t.enable_padding(pad_id=1,pad_token="<pad>")
o=ort.SessionOptions();o.intra_op_num_threads=4;o.inter_op_num_threads=1
start=time.perf_counter();m=ort.InferenceSession("model.onnx",sess_options=o,providers=["CPUExecutionProvider"]);loadms=(time.perf_counter()-start)*1000
keys={x.name for x in m.get_inputs()}
def encode(xs):
 v=t.encode_batch(xs); mask=np.asarray([x.attention_mask for x in v],dtype=np.int64)
 options={"input_ids":np.asarray([x.ids for x in v],dtype=np.int64),"attention_mask":mask,
          "token_type_ids":np.asarray([x.type_ids for x in v],dtype=np.int64)}
 h=m.run(None,{k:options[k] for k in keys})[0]
 if len(h.shape)!=3 or h.shape[2]!=384 or not np.isfinite(h).all(): raise ValueError("unexpected embedding")
 emb=(h*mask[:,:,None]).sum(axis=1)/mask.sum(axis=1)[:,None]
 norm=np.linalg.norm(emb,axis=1,keepdims=True)
 if not np.all(norm>0): raise ValueError("empty embedding")
 return emb/norm, sum(any(x.overflowing) for x in v)
start=time.perf_counter()
batches=[encode(["passage: "+d["text"] for d in docs[i:i+8]]) for i in range(0,len(docs),8)]
mv=np.concatenate([a for a,_ in batches]); clipped=sum(n for _,n in batches)
corpusms=(time.perf_counter()-start)*1000
ranks={};times=[]
for rr in range(4):
 for key,q in cases:
  start=time.perf_counter()
  qv,n=encode(["query: "+q]); assert not n
  scored=sorted(zip([x["id"] for x in docs],(mv@qv[0]).tolist()),key=lambda x:(-x[1],x[0]))[:10]
  if rr>0:times.append((time.perf_counter()-start)*1000)
  if rr==0:ranks[key]=scored
p95=sorted(times)[int(np.ceil(len(times)*.95))-1]
json.dump(dict(ranks=ranks,timing=dict(p95_ms=p95,load_ms=loadms,corpus_ms=corpusms,clipped=clipped,samples=len(times))),open("hybrid-dense.json","w"))

RUN_ML
"$NODE" --disable-warning=ExperimentalWarning .signal-hybrid.mjs readback

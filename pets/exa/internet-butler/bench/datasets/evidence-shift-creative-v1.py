#!/usr/bin/env python3
"""Generate/replay an owner-private, source-pinned *synthetic* creative shift fixture.
Supply exactly the four source JSON bytes in a private ephemeral source directory.
No network, project writes, raw source copy, model, training or publication."""
import argparse
import copy
import tempfile
import hashlib
import json
from pathlib import Path

SCHEMA = "butler.evidence-shift-creative/v1"
ROOT=Path(__file__).resolve().parent
DATA=ROOT/"evidence-shift-creative-v1.json"
FAMILIES=[
 {"id":"creative-taika-field","split":"dev","file":"taika.json","repo":"SalesSquad/taika-creative-studio","ref":"ca081b1321ffdef967a40faf954024aabe2475c6","path":"studio-v2/verification/field-editable-workflow-20261208/integrated-ci03-receipt.json","blob":"5c0bdd44a2ca5203ebeb7ace5d4499f998f84479","sha256":"b5078013c401a256a0fdedf5ebf514fa96427c02787792ad6257907fa197ab59",
  "fields":[("manifest_assets","value","/producer_manifest_assets"),("rendered_count","count","/rendered"),("cache_hits","value","/journey/cache_hits"),("protected_layers","value","/journey/protected_layers_unchanged"),("event_chain_verified","value","/journey/event_chain_verified"),("published","value","/journey/published")]},
 {"id":"creative-rive-manifest","split":"dev","file":"rive.json","repo":"SalesSquad/RiveMotionKit","ref":"35c26191c8354478ab65aea8268ea8af85fe30cc","path":"apps/consumer-fixture/fixtures/manifest.json","blob":"c7949356f3aac9ae95530ce0d4d28ec8a3f8a27d","sha256":"b4375e16c26e78cf247bb4f4cc76b3438c514235d2779030b27a48a7aa1bf891",
  "fields":[("component_count","count","/components"),("total_asset_bytes","sum:bytes","/components"),("binding_count","sum_count:bindings","/components"),("first_progress_default","value","/components/0/bindings/0/default"),("first_component_bytes","value","/components/0/bytes"),("second_component_bytes","value","/components/1/bytes")]},
 {"id":"creative-loom-motion","split":"holdout","file":"loom.json","repo":"SalesSquad/loom","ref":"7c86779d912deab32c5ff710ab9ae2316d375df5","path":"docs/evidence/motion-preview-editor/receipt.json","blob":"956fe83a68ac91915c040d849c475cb65ec0bb34","sha256":"c0563be32f862120598bc0b55d6bbe350ecc7f3f95da942e0f397afac15de77d",
  "fields":[("negative_cases","value","/negative_cases"),("cancel_restores","value","/cancel_restores"),("saved_document_reopened","value","/saved_document_reopened"),("endpoint_changed_pixels","value","/comparisons/endpoint/changed_pixels_gt_3"),("motion_changed_pixels","value","/comparisons/motion/changed_pixels_gt_3"),("reduced_changed_pixels","value","/comparisons/reduced/changed_pixels_gt_3")]},
 {"id":"creative-design-native","split":"holdout","file":"design.json","repo":"SalesSquad/design-studio","ref":"9b1ea0323129b063719f8fad804f1400ca9d07d5","path":"creative-operations/aether-living/evidence-v2/native-spatial-receipt.json","blob":"950f013c13d3ef5730227e8a25c9661271ba40ef","sha256":"e84ab940331165c24eb28c0818ff4388f4910edefb6a41b6fd255e37463f1006",
  "fields":[("part_count","count","/geometry/parts"),("samples","value","/geometry/samples"),("resolution_width","value","/geometry/resolution/0"),("file_count","count","/files"),("vertices_total","sum:vertices","/geometry/parts"),("faces_total","sum:faces","/geometry/parts")]}
]
RIGHTS="owner-private-source-reference-only"
ORIGIN="synthetic-derived-from-pinned-owner-evidence"
LABEL="deterministic-synthetic-oracle-not-gold"

def verify_source(path, family):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=family["sha256"]:
        raise ValueError("source SHA-256 mismatch: "+family["id"])
    blob=hashlib.sha1(b"blob "+str(len(raw)).encode("ascii")+b"\0"+raw).hexdigest()
    if blob!=family["blob"]:
        raise ValueError("source Git blob mismatch: "+family["id"])
    return json.loads(raw)

def path_value(obj,path):
    for key in path.split("/")[1:]:
        obj=obj[int(key)] if isinstance(obj,list) else obj[key]
    return obj

def extract(obj,op,selector):
    val=path_value(obj,selector)
    if op=="count": val=len(val)
    elif op.startswith("sum:"): val=sum(x[op[4:]] for x in val)
    elif op.startswith("sum_count:"): val=sum(len(x[op[10:]]) for x in val)
    elif op!="value": raise ValueError("unknown source selector")
    if type(val) not in (int,bool): raise ValueError("unsupported source value")
    return val

def canonical_value(x):
    # Python bool is a subclass of int; distinct JSON type identities matter.
    return (type(x).__name__,x)

def oracle(before,after):
    # Independent two-set rule: conflict takes precedence, then missing.
    left={canonical_value(x) for x in before}
    right={canonical_value(x) for x in after}
    if len(left)>1 or len(right)>1: return "conflict"
    if not left or not right: return "missing"
    return "same" if left==right else "changed"

def derive(source_dir):
    rows=[]
    for family in FAMILIES:
        parsed=verify_source(source_dir/family["file"],family)
        source={k:family[k] for k in ("repo","ref","path","blob","sha256")}
        for field,op,selector in family["fields"]:
            v=extract(parsed,op,selector); alt=not v if type(v) is bool else v+1
            cases=[
                ("same",[v],[v],"same"),
                ("same_duplicate",[v,v],[v],"same"),
                ("changed",[v],[alt],"changed"),
                ("missing_before",[],[v],"missing"),
                ("missing_after",[v],[],"missing"),
                ("conflict_before",[v,alt],[v],"conflict"),
                ("conflict_after",[v],[v,alt],"conflict")]
            for mutation,before,after,label in cases:
                if oracle(before,after)!=label: raise AssertionError("independent oracle disagreement")
                rows.append({"id":family["id"]+"-"+field+"-"+mutation,"sourceFamily":family["id"],"groupId":family["id"]+"-"+field,"split":family["split"],
                    "origin":ORIGIN,"labelKind":LABEL,"rights":RIGHTS,"trainingEligible":False,"publicationEligible":False,
                    "source":{**source,"selector":op+":"+selector},"field":field,
                    "type":"boolean" if type(v) is bool else "integer","mutation":mutation,
                    "sourceBaselineValue":v,"before":before,"after":after,"expected":label})
    return {"schema":SCHEMA,"scope":"offline derived synthetic observations only; no actual temporal change, entity inference, efficacy, training, or publication claim",
      "families":[{k:f[k] for k in ("id","split","repo","ref","path","blob","sha256")} for f in FAMILIES],"rows":rows}

def encoded(obj):
    return (json.dumps(obj,ensure_ascii=False,sort_keys=True,indent=2)+"\n").encode("utf-8")

def validate(dataset):
    assert dataset["schema"]==SCHEMA
    families={f["id"]:f for f in dataset["families"]}
    assert len(families)==4
    splits={};ids=set();counts={};labels={};fields={};groups={}
    for r in dataset["rows"]:
        assert r["id"] not in ids;ids.add(r["id"])
        family=families[r["sourceFamily"]]
        assert r["split"]==family["split"]
        assert r["groupId"]==r["sourceFamily"]+"-"+r["field"]
        groups.setdefault(r["groupId"],set()).add(r["mutation"])
        assert all(r["source"][k]==family[k] for k in ("repo","ref","path","blob","sha256"))
        assert r["rights"]==RIGHTS and r["origin"]==ORIGIN and r["labelKind"]==LABEL
        assert not r["trainingEligible"] and not r["publicationEligible"]
        assert r["expected"]==oracle(r["before"],r["after"])
        ty=bool if r["type"]=="boolean" else int
        assert type(r["sourceBaselineValue"]) is ty and all(type(x) is ty for x in r["before"]+r["after"])
        assert r["sourceBaselineValue"] in r["before"]+r["after"]
        splits.setdefault(r["split"],set()).add(r["sourceFamily"])
        counts[r["split"]]=counts.get(r["split"],0)+1
        labels[r["expected"]]=labels.get(r["expected"],0)+1
        fields.setdefault(r["sourceFamily"],set()).add(r["field"])
    assert splits["dev"].isdisjoint(splits["holdout"])
    assert counts=={"dev":84,"holdout":84}
    assert labels=={"same":48,"changed":24,"missing":48,"conflict":48}
    assert all(len(v)==6 for v in fields.values())
    assert len(groups)==24 and all(len(v)==7 for v in groups.values())
    return {"rows":len(ids),"sourceFamilies":len(families),"sourceFields":sum(map(len,fields.values())),"groups":len(groups),
        "splitRows":counts,"labelRows":labels,"sourceFamilyOverlap":0,"trainingEligibleRows":0,"publicationEligibleRows":0}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source-dir",type=Path,required=True)
    p.add_argument("--generate",action="store_true",help="write the deterministic dataset in this task branch")
    a=p.parse_args()
    dataset=derive(a.source_dir); raw=encoded(dataset); result=validate(dataset)
    if a.generate: DATA.write_bytes(raw)
    else: assert DATA.read_bytes()==raw,"dataset differs from source replay"
    # Independent source and group controls; never modify the original fixture.
    first=FAMILIES[0]; original=(a.source_dir/first["file"]).read_bytes()
    with tempfile.TemporaryDirectory(prefix="creative-shift-negative-") as tmp:
        changed=Path(tmp)/"changed.json"; changed.write_bytes(original+b"\n")
        try: verify_source(changed,first)
        except ValueError: pass
        else: raise AssertionError("tampered source admitted")
    for field,value in (("split","holdout"),("expected","changed"),("trainingEligible",True),("groupId","unrelated")):
        bad=copy.deepcopy(dataset);bad["rows"][0][field]=value
        try: validate(bad)
        except AssertionError: pass
        else: raise AssertionError("invalid fixture row admitted: "+field)
    assert oracle([True],[1])=="changed"
    assert oracle([1,2],[])=="conflict"
    assert oracle([],[1])=="missing"
    result.update(datasetSha256=hashlib.sha256(raw).hexdigest(),sourcePinsVerified=4,syntheticOnly=True,
        independentGoldRows=0,negativeControls=8,rawSourceBytesRetained=False)
    print(json.dumps(result,sort_keys=True))
if __name__=="__main__": main()

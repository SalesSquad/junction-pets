#!/usr/bin/env python3
"""Reproducible source-pinned closed-world EvidenceShift corpus (no model fit)."""
import argparse, hashlib, json, pathlib, re, subprocess, tomllib
# Split frozen by project identity. No row-level split or training.
FAMILIES = {
 "Cadence":("train",[("crates/cadence-audio/Cargo.toml",["package.name","package.version","package.edition","dependencies#count"])]),
 "RiveMotionKit":("train",[("package.json",["name","private","scripts#count"]),("crates/motion-genome/Cargo.toml",["package.name","package.version"])]),
 "loom":("train",[("crates/loom-layout/Cargo.toml",["package.name","package.version","package.edition","dependencies#count","features#count"])]),
 "harmaja-wind-lab":("train",[("native/wind-intelligence-fusion/Cargo.toml",["package.name","package.version","package.edition"])]),
 "taimivideogen":("train",[("package.json",["name","version","dependencies#count","scripts#count"])]),
 "bankmatch":("train",[("package.json",["name","version","private","scripts#count"])]),
 "taimi-native":("dev",[("apps/web/package.json",["name","version","private","scripts#count"])]),
 "savi":("dev",[("crates/savi-core/Cargo.toml",["package.name","dependencies#count"])]),
 "NativeDesignLab":("test",[("Kide/catalog.json",["schemaVersion","productionApproved","components#count","compositionCollection#count"]),("Apps/Reference50/HouseholdCalendar/RustCore/Cargo.toml",["package.name","package.version"])]),
 "diagram-studio":("test",[("engine/Cargo.toml",["package.name","package.version","package.edition"]),("studio/catalog.json",["native_modes#count","upstream_types#count"])]),
 "youth-employment-observatory":("test",[("atlas/crates/atlas-kernel/Cargo.toml",["package.name","package.version","package.edition","dependencies#count"])]),
}
MISSING=object()
def git(repo,*args):return subprocess.check_output(["git","-C",str(repo),*args],stderr=subprocess.DEVNULL)
def ref(repo,rev):return git(repo,"rev-parse",rev).decode().strip()
def value(doc,selector):
 if doc is MISSING:return MISSING
 keys=selector.removesuffix("#count").split("."); obj=doc
 for k in keys:
  if not isinstance(obj,dict) or k not in obj:return MISSING
  obj=obj[k]
 if selector.endswith("#count"):
  return len(obj) if isinstance(obj,(dict,list)) else MISSING
 return obj if type(obj) in (str,int,bool) else MISSING
def load(repo,rev,path):
 tree=ref(repo,rev+"^{tree}")
 found=git(repo,"ls-tree","-z",rev,"--",path)
 if not found:
  return dict(revision=rev,path=path,treeSha=tree,exists=False,blobSha=None,sha256=None,format="json" if path.endswith(".json") else "toml"),MISSING
 header,foundpath=found.rstrip(b"\0").split(b"\t")
 if foundpath.decode()!=path or header.split()[1]!=b"blob":raise ValueError("unexpected source identity")
 oid=header.split()[2].decode();raw=git(repo,"show",rev+":"+path)
 actual=hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
 if actual!=oid:raise ValueError("source blob mismatch")
 fmt="json" if path.endswith(".json") else "toml"
 return dict(revision=rev,path=path,treeSha=tree,exists=True,blobSha=oid,sha256=hashlib.sha256(raw).hexdigest(),format=fmt),json.loads(raw) if fmt=="json" else tomllib.loads(raw.decode())
def different(v):
 if type(v) is bool:return not v
 if type(v) is int:return v+1
 if re.fullmatch(r"\d+\.\d+\.\d+",v):
  a,b,c=v.split(".");return f"{a}.{b}.{int(c)+1}"
 if v in ("2021","2024"):return "2024" if v=="2021" else "2021"
 return v+"-synthetic"
def build(owner_root,pins):
 families=[];pairs=[];skipped=[]
 for repo,(split,paths) in FAMILIES.items():
  folder=owner_root/repo
  revisions=pins[repo] if pins else {"current":ref(folder,"HEAD"),"prior":ref(folder,"HEAD~8")}
  fam={"id":repo,"repository":"SalesSquad/"+repo,"split":split,"revisions":revisions,"rights":"owner-private-source-research-only","sources":[]}
  for path,selectors in paths:
   snapshots={}
   for name in ("current","prior"):
    src,doc=load(folder,revisions[name],path);src["id"]=f"{name}:{path}";snapshots[name]=(src,doc);fam["sources"].append(src)
   cur,curdoc=snapshots["current"];prior,priordoc=snapshots["prior"]
   for key in selectors:
    current=value(curdoc,key)
    if current is MISSING:skipped.append({"family":repo,"path":path,"selector":key,"reason":"no current exact scalar"});continue
    before=value(priordoc,key)
    alternative=different(current)
    pair_id=f"{repo}:{path}:{key}"
    def e(src,v,origin):return {"sourceId":src["id"],"selector":key,"value":v,"origin":origin}
    def case(variant,srcs,ev,label,prov):return {"id":pair_id+":"+variant,"variant":variant,"sourceRefs":[s["id"] for s in srcs],"evidence":ev,"label":label,"provenance":prov}
    cases=[
     case("current",[cur],[e(cur,current,"source-derived")],"supported","source-derived"),
     case("prior",[prior],[] if before is MISSING else [e(prior,before,"source-derived")],"unknown" if before is MISSING else "supported" if type(before) is type(current) and before==current else "refuted","source-derived"),
     case("withdrawal",[cur],[],"unknown","synthetic-counterfactual"),
     case("changed",[cur],[e(cur,alternative,"synthetic-counterfactual")],"refuted","synthetic-counterfactual"),
     case("conflict",[cur],[e(cur,current,"source-derived"),e(cur,alternative,"synthetic-counterfactual")],"conflict","synthetic-counterfactual"),
    ]
    pairs.append({"id":pair_id,"familyId":repo,"selector":key,"path":path,"question":f"In the supplied {repo} snapshot of {path}, does {key} equal {json.dumps(current,ensure_ascii=False)}?","assertedValue":current,"cases":cases})
  families.append(fam)
 return {"schema":"butler.evidence-shift/v1","rights":"owner-private-source-research-only","labeling":"closed-world deterministic typed scalar comparison; not human annotation","trainingAdmitted":False,"productionEligible":False,"splits":{s:[f["id"] for f in families if f["split"]==s] for s in ("train","dev","test")},"families":families,"pairs":pairs,"skippedSelectors":skipped}
def main():
 p=argparse.ArgumentParser();p.add_argument("--owners",type=pathlib.Path,required=True);p.add_argument("--out",type=pathlib.Path,required=True);p.add_argument("--pins",type=pathlib.Path);a=p.parse_args()
 pins=None
 if a.pins:pins={f["id"]:f["revisions"] for f in json.loads(a.pins.read_text())["families"]}
 a.out.write_text(json.dumps(build(a.owners,pins),indent=2,ensure_ascii=False)+"\n")
if __name__=="__main__":main()

"""Independent structural and label checks for the closed-world EvidenceShift dataset."""
import collections, copy, json, pathlib, re, unittest
DATA=pathlib.Path(__file__).parent/"datasets/evidence-shift-v1.json"
def typed(v):
 if type(v) not in (str,int,bool):raise ValueError("invalid scalar")
 return json.dumps(v,sort_keys=True,ensure_ascii=False)
def oracle(target,evidence):
 values={typed(e["value"]) for e in evidence}
 if len(values)>1:return "conflict"
 if not values:return "unknown"
 return "supported" if values=={typed(target)} else "refuted"
def validate(d):
 def require(value,reason):
  if not value:raise ValueError(reason)
 require(d["schema"]=="butler.evidence-shift/v1" and d["trainingAdmitted"] is False and d["productionEligible"] is False,"research boundary")
 family={f["id"]:f for f in d["families"]}
 require(len(family)==len(d["families"]),"duplicate family")
 membership=[x for s in d["splits"].values() for x in s]
 require(set(membership)==set(family) and len(membership)==len(set(membership)),"family split collision")
 sources={}
 for fid,f in family.items():
  require(fid in d["splits"][f["split"]],"split mismatch")
  require(f["rights"]=="owner-private-source-research-only","rights mismatch")
  s={x["id"]:x for x in f["sources"]};require(len(s)==len(f["sources"]),"duplicate source")
  for x in s.values():
   require(re.fullmatch("[0-9a-f]{40}",x["revision"]) and re.fullmatch("[0-9a-f]{40}",x["treeSha"]),"unbound revision")
   role=x["id"].split(":",1)[0]
   require(x["revision"]==f["revisions"][role] and x["id"]==role+":"+x["path"],"source mismatch")
   if x["exists"]:
    require(re.fullmatch("[0-9a-f]{40}",x["blobSha"]) and re.fullmatch("[0-9a-f]{64}",x["sha256"]),"unbound file")
   else:require(x["blobSha"] is None and x["sha256"] is None,"absent file has blob")
  sources[fid]=s
 keys=set();caseids=set()
 for p in d["pairs"]:
  require(p["id"] not in keys,"duplicate pair");keys.add(p["id"])
  reference=sources[p["familyId"]]
  variants={c["variant"]:c for c in p["cases"]}
  require(len(p["cases"])==5 and set(variants)=={"current","prior","withdrawal","changed","conflict"},"missing variant")
  for c in p["cases"]:
   require(c["id"] not in caseids,"duplicate case");caseids.add(c["id"])
   require(c["sourceRefs"] and all(x in reference and reference[x]["path"]==p["path"] for x in c["sourceRefs"]),"foreign source reference")
   require(c["sourceRefs"]==[("prior" if c["variant"]=="prior" else "current")+":"+p["path"]],"wrong snapshot")
   for e in c["evidence"]:
    require(e["sourceId"] in c["sourceRefs"] and e["selector"]==p["selector"] and reference[e["sourceId"]]["exists"],"unbound evidence")
   expect="source-derived" if c["variant"] in ("current","prior") else "synthetic-counterfactual"
   require(c["provenance"]==expect,"incorrect provenance")
   expected_origins={"current":{"source-derived"},"prior":{"source-derived"} if c["evidence"] else set(),"withdrawal":set(),"changed":{"synthetic-counterfactual"},"conflict":{"source-derived","synthetic-counterfactual"}}
   require({e["origin"] for e in c["evidence"]}==expected_origins[c["variant"]],"evidence origin mismatch")
   require(c["label"]==oracle(p["assertedValue"],c["evidence"]),"wrong label")
  require(variants["current"]["label"]=="supported" and variants["withdrawal"]["label"]=="unknown" and variants["changed"]["label"]=="refuted" and variants["conflict"]["label"]=="conflict","counterfactual mismatch")
 return len(family),len(keys),len(caseids)
class EvidenceShiftTest(unittest.TestCase):
 def setUp(self):self.d=json.loads(DATA.read_text())
 def test_exact_independent_labels(self):self.assertEqual(validate(self.d),(11,45,225))
 def test_source_history_not_synthetic(self):
  c=collections.Counter(p["cases"][1]["label"] for p in self.d["pairs"])
  self.assertEqual(c,{"supported":38,"refuted":2,"unknown":5})
 def test_typed_bool_and_int_distinct(self):
  self.assertEqual(oracle(True,[{"value":1}]),"refuted")
  self.assertEqual(oracle(True,[{"value":1},{"value":True}]),"conflict")
 def test_reject_wrong_label(self):
  d=copy.deepcopy(self.d);d["pairs"][0]["cases"][0]["label"]="refuted"
  with self.assertRaisesRegex(ValueError,"wrong label"):validate(d)
 def test_reject_cross_family_overlap(self):
  d=copy.deepcopy(self.d);d["splits"]["dev"].append(d["splits"]["train"][0])
  with self.assertRaisesRegex(ValueError,"family split collision"):validate(d)
 def test_reject_fabricated_provenance(self):
  d=copy.deepcopy(self.d);d["pairs"][0]["cases"][3]["provenance"]="source-derived"
  with self.assertRaisesRegex(ValueError,"incorrect provenance"):validate(d)
 def test_reject_foreign_source(self):
  d=copy.deepcopy(self.d);d["pairs"][0]["cases"][0]["sourceRefs"]=["current:wrong"]
  with self.assertRaisesRegex(ValueError,"foreign source reference"):validate(d)
 def test_reject_authority_change(self):
  d=copy.deepcopy(self.d);d["trainingAdmitted"]=True
  with self.assertRaisesRegex(ValueError,"research boundary"):validate(d)
if __name__=="__main__":unittest.main()

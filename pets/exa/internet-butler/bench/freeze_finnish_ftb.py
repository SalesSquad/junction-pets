#!/usr/bin/env python3
"""Freeze a publisher-labeled Finnish nominal lexical diagnostic; no training.
The input is an exact externally provided CC BY 4.0 corpus, not bundled text.
Produces a task-local fixture for scoring; do not commit emitted text."""
import hashlib
import json
import pathlib
import re
import sys

PINS = {
    "dev": "676c3e0d09f2ee6c23ab8e8fef4dad86e56693beb742c1a9b2761e36bbac5c4c",
    "test": "f7b738e86bf79c4c2db18ad8141649b175846d9f57c452ac1ca8671cc34f954e",
}
REV = "0eb47468cf2a4eb37c6f7ff35ec28cc525e82746"
LICENSE = "492fc0da8e9e5beecf59f5740e90482a256c8b59da6a46766aa778475969c507"
WORD = re.compile(r"[a-zåäö]+\Z")
def sha(b): return hashlib.sha256(b).hexdigest()
def h(s): return sha(s.encode("utf-8"))
def check(condition, msg):
    if not condition:
        raise ValueError(msg)
def read(root, split):
    raw = (root / f"fi_ftb-ud-{split}.conllu").read_bytes()
    check(sha(raw) == PINS[split], "source digest mismatch")
    result = []
    for block in raw.decode("utf-8").strip().split("\n\n"):
        rows = [line.split("\t") for line in block.splitlines() if line and not line.startswith("#")]
        words = [(x[1].lower(), x[2].lower(), x[3], x[5]) for x in rows if len(x)==10 and x[0].isdigit()]
        if not words: continue
        ids = [line.split("=",1)[1].strip() for line in block.splitlines() if line.startswith("# sent_id =")]
        check(len(ids)==1, "source sentence id")
        result.append({"id":split+":"+ids[0], "words":words, "text":" ".join(w[0] for w in words)})
    check(len({x["id"] for x in result})==len(result), "duplicate sentence")
    return result
def build(root):
    check(sha((root/"LICENSE.txt").read_bytes())==LICENSE,"license digest mismatch")
    fixture = []
    used_lemmas = set()
    for split in ("dev","test"):
        source = read(root,split)
        potentials = []
        for doc in source:
            for form,lemma,pos,features in doc["words"]:
                if pos in {"NOUN","ADJ"} and len(lemma)>=5 and WORD.fullmatch(lemma) and WORD.fullmatch(form) and form!=lemma and "Case=" in features:
                    potentials.append((h(split+"|"+lemma+"|"+doc["id"]+"|"+form),lemma,doc))
        potentials.sort(key=lambda x:x[0])
        selected=0
        for _,lemma,positive in potentials:
            if lemma in used_lemmas: continue
            # Hard negative from first-three-letter similarity, independent of
            # any candidate algorithm/suffix set. Second/third uniformly chosen
            # via fixed SHA order. Gold is the publisher lemma annotation.
            eligible=[d for d in source if d["id"]!=positive["id"] and all(w[1]!=lemma for w in d["words"])]
            hard=[d for d in eligible if any(w[0].startswith(lemma[:3]) for w in d["words"])]
            if not hard or len(eligible)<3: continue
            order=lambda d: h(split+"|"+lemma+"|"+d["id"])
            near=min(hard,key=order)
            other=sorted((d for d in eligible if d["id"]!=near["id"]),key=order)[:2]
            check(len(other)==2,"negative pool")
            only=lambda d: {"id":d["id"],"text":d["text"]}
            fixed=[near,*other]; positive_pool=[positive,near,other[0]]; missing_pool=fixed
            base=h(split+"|"+lemma+"|"+positive["id"])
            for variant,pool,gold in [("present",positive_pool,positive["id"]),("missing",missing_pool,None)]:
                docs=sorted((only(d) for d in pool),key=lambda d:d["id"])
                fixture.append({"id":base+":"+variant,"split":split,"query":lemma,"docs":docs,"gold":gold})
            used_lemmas.add(lemma); selected+=1
            if selected==128: break
        check(selected==128,"not enough eligible lexical groups")
    return {"schema":"butler.finnish-ftb-lexical-diagnostic/v1","sourceRevision":REV,"sourceSha256":PINS,"licenseSha256":LICENSE,
            "labelKind":"publisher morphological lemma annotation; not semantic relevance",
            "trainingEligible":False,"rows":fixture}
if __name__=="__main__":
    check(len(sys.argv)==3,"usage: freeze_finnish_ftb.py SOURCE_DIR NEW_OUTPUT")
    result=build(pathlib.Path(sys.argv[1]))
    with open(sys.argv[2],"x",encoding="utf-8") as f:
        f.write(json.dumps(result,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n")

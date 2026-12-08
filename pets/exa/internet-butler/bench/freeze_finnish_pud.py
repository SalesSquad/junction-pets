#!/usr/bin/env python3
"""Freeze a source- and project-distinct PUD document lexical diagnostic.
No provider, learner, retrieval results or previous performance is an input.
Do not commit the emitted data, which contains licensed source text."""
import hashlib
import json
import pathlib
import re
import sys
from collections import defaultdict
from freeze_finnish_ftb import read as read_ftb, PINS as FTB_PINS

REV="cdfb74a6201e6347d2fdb0cc2a04ca9c3ec645cd"
PUD_SHA="303c3d03795ca8ddb3340d4d7c2ac28d2aaececa8f9ba962f0440f5c2c2412a0"
LICENSE_SHA="899b1804a12ebc090b96339614eede1b64b686721b650a71430b55b5235f7f79"
PRIOR_FTB_SHA="67e60b58a6b4e7687a1bacd68afb2417eed2b724d2399e505228bccdc7e654e6"
PRIOR_TWINS_SHA="6e947c29e00ad207a1ad4229bc8b83eb324d7134a91ee96a49db00b79eb556b3"
WORD=re.compile(r"[a-zåäö]+\Z")
def sha(b): return hashlib.sha256(b).hexdigest()
def h(text): return sha(text.encode("utf-8"))
def check(ok, message):
    if not ok: raise ValueError(message)
def pinned(path,digest):
    raw=path.read_bytes();check(sha(raw)==digest,"source digest mismatch");return raw
def normalized(text):
    return " ".join(re.findall(r"[^\W_]+",text.casefold(),flags=re.UNICODE))
def read_pud(root):
    raw=pinned(root/"fi_pud-ud-test.conllu",PUD_SHA)
    pinned(root/"LICENSE.txt",LICENSE_SHA)
    docs={};current=None;sentence_ids=set()
    for block in raw.decode("utf-8").strip().split("\n\n"):
        lines=block.splitlines()
        new=[x.split("=",1)[1].strip() for x in lines if x.startswith("# newdoc id =")]
        if new:
            check(len(new)==1 and new[0] not in docs and new[0][0] in "nw","document id")
            current=new[0];docs[current]={"id":current,"genre":"news" if current[0]=="n" else "wikipedia","sentences":[],"words":[]}
        sid=[x.split("=",1)[1].strip() for x in lines if x.startswith("# sent_id =")]
        check(current is not None and len(sid)==1 and sid[0] not in sentence_ids and sid[0].startswith(current),"sentence identity")
        sentence_ids.add(sid[0])
        tokens=[x.split("\t") for x in lines if x and not x.startswith("#")]
        words=[(x[1].lower(),x[2].lower(),x[3],x[5]) for x in tokens if len(x)==10 and x[0].isdigit()]
        check(bool(words),"empty sentence")
        docs[current]["words"].extend(words)
        docs[current]["sentences"].append(" ".join(w[0] for w in words))
    check(len(docs)==397 and len(sentence_ids)==1000,"unexpected source counts")
    for d in docs.values(): d["text"]=" ".join(d["sentences"])
    return list(docs.values())
def build(pud,ftb,prior_fixture,twins):
    old=json.loads(pinned(prior_fixture,PRIOR_FTB_SHA));previous=set(row["query"] for row in old["rows"])
    twin=json.loads(pinned(twins,PRIOR_TWINS_SHA))
    # Exact normalized-source equality controls, not semantic contamination proof.
    previous_texts={normalized(d["text"]) for split in ("dev","test") for d in read_ftb(ftb,split)}
    previous_texts.update(normalized(c["text"]) for r in twin["rows"] for c in r["candidates"])
    source=read_pud(pud)
    overlapping={d["id"] for d in source if any(normalized(s) in previous_texts for s in [d["text"],*d["sentences"]])}
    allowed=[d for d in source if d["id"] not in overlapping]
    used=set(previous);rows=[];selected_by_genre={};source_docs_by_genre={}
    for genre in ("news","wikipedia"):
        docs=[d for d in allowed if d["genre"]==genre]
        possible=[]
        for d in docs:
            for form,lemma,pos,features in d["words"]:
                if pos in {"NOUN","ADJ"} and len(lemma)>=5 and WORD.fullmatch(lemma) and WORD.fullmatch(form) and form!=lemma and "Case=" in features:
                    possible.append((h(genre+"|"+lemma+"|"+d["id"]+"|"+form),lemma,d))
        possible.sort(key=lambda x:x[0]);selected=0;doc_count=defaultdict(int)
        for _,lemma,positive in possible:
            if lemma in used or doc_count[positive["id"]]>=2: continue
            eligible=[d for d in docs if d["id"]!=positive["id"] and all(w[1]!=lemma for w in d["words"])]
            hard=[d for d in eligible if any(w[0].startswith(lemma[:3]) for w in d["words"])]
            if not hard or len(eligible)<3: continue
            order=lambda d:h(genre+"|"+lemma+"|"+d["id"])
            near=min(hard,key=order);others=sorted((d for d in eligible if d["id"]!=near["id"]),key=order)[:2]
            only=lambda d:{"id":d["id"],"text":d["text"]}
            base=h(genre+"|"+lemma+"|"+positive["id"])
            for variant,pool,gold in [("present",[positive,near,others[0]],positive["id"]),("missing",[near,*others],None)]:
                rows.append({"id":base+":"+variant,"genre":genre,"sourceGroup":positive["id"],"query":lemma,
                             "docs":sorted((only(d) for d in pool),key=lambda d:d["id"]),"gold":gold})
            doc_count[positive["id"]]+=1;selected+=1;used.add(lemma)
            if selected==128:break
        check(selected==128,"not enough independent lexical groups")
        selected_by_genre[genre]=selected;source_docs_by_genre[genre]=len(doc_count)
    return {"schema":"butler.finnish-pud-document-diagnostic/v1","revision":REV,"sourceSha256":PUD_SHA,"licenseSha256":LICENSE_SHA,
            "earlierFtbFixtureSha256":PRIOR_FTB_SHA,"earlierFtbSourceSha256":FTB_PINS,"earlierTwinsSha256":PRIOR_TWINS_SHA,
            "sourceDocuments":len(source),"excludedExactTextOverlapDocuments":len(overlapping),"uniquePriorLemmaExclusions":len(previous),
            "groupsByGenre":selected_by_genre,"positiveDocumentFamilies":source_docs_by_genre,
            "trainingEligible":False,"labelKind":"publisher morphological lemma occurrence within document; no semantic relevance",
            "rows":rows}
if __name__=="__main__":
    check(len(sys.argv)==6,"usage: freeze_finnish_pud.py PUD_DIR FTB_DIR PRIOR_FTB_FIXTURE PRIOR_TWINS NEW_OUTPUT")
    result=build(*(pathlib.Path(x) for x in sys.argv[1:5]))
    with open(sys.argv[5],"x",encoding="utf-8") as f:f.write(json.dumps(result,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n")

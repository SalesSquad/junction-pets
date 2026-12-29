#!/usr/bin/env python3
"""Freeze an exact publisher-defined technical identifier retrieval diagnostic.
Own benign technical Markdown only; no semantic/human relevance labels."""
import hashlib,json,pathlib,re,subprocess,sys
ROOT=pathlib.Path(__file__).resolve().parents[4]
REV="098eed8312184b1e7f838fcf0218d781504dde82"
PINS=[
("adoption","services/evidence-kit/docs/ADOPTION.md","2c59591519c8ddc7cf78e1ed105334adb59e0d78","6c09b8bd6570950b6db33571630f2e885e650a311162e5f0977372f1ce7540d7"),
("contract","services/evidence-kit/docs/CONTRACT.md","4c64035d0457393de10c103ba2f3069816389523","ffc1536c2fd577175cc312d57e936bff30b838090e31706ebd2394510c9232ed"),
("qualification","services/evidence-kit/docs/QUALIFICATION.md","ebc3395d5f71f0dce37e2416400cdeb7d2acf02d","db62da8d885d03be1bc959a4ab7b16a7379d0c00cb47e460ea3ec43d247c56f5"),
("stoa","services/evidence-kit/docs/STOA-REUSE.md","8f2d75780a169873413b219fb678e3c482dd8198","097b277063223a41e4db249d9d071968d838b2d433ecf743e2143bbb9898adb3"),
("search","pets/exa/SEARCH_RANKING.md","cb410489d284f066b7493d0807ce07e5ed96946b","ce7486fc132f047a51f52cbf85e3da846ce5a2ad51bca4de28f168d139e1b11e"),
("media","pets/cloudinary/MEDIA_CONTRACT.md","6147f13cfa2ba8393d14fbe8b61ef2c0f6ef21e3","0efab31ca288e1ecb66a1fedc23f9dda553e7bc825ea9dd0b6e62445f70c64ad"),
("motion","pets/rokoko/RETARGETING.md","19288bbdb3760c1d9c5c089263f2f99e87f5ed40","70bc6f715f59305461708b8a096aeeb0bb2053ff6e10f786320d5a7bde86609e"),
("recipe","pets/valio-aimo/RECIPE_SCALING_CONTRACT.md","a9bc09b2dc33882385ceccc0900864f351d29031","eb2a191b7cb17de6efbfe2983990d9a9efdb0d9c62b525d5e4da1b07d6bb5713"),
]
def sha(b):return hashlib.sha256(b).hexdigest()
def check(ok,msg):
    if not ok:raise ValueError(msg)
def words(s):
    # The diagnostic transforms publisher inline code into readable spacing;
    # no ranker is imported or used for selection.
    s=re.sub(r"([A-Z]+)([A-Z][a-z])",r"\1 \2",s)
    s=re.sub(r"([a-z0-9])([A-Z])",r"\1 \2",s)
    return re.split(r"[._-]+|\s+",s.lower())
def build():
    docs=[]
    for ident,path,blob,digest in PINS:
        raw=subprocess.check_output(["git","-C",str(ROOT),"show",REV+":"+path])
        actual=subprocess.check_output(["git","-C",str(ROOT),"rev-parse",REV+":"+path],text=True).strip()
        check(sha(raw)==digest and actual==blob,"source pin mismatch")
        docs.append({"id":ident,"path":path,"blob":blob,"sha256":digest,"text":raw.decode("utf-8")})
    rows=[];anchors=set()
    for d in docs:
        for label in sorted(set(re.findall(r"`([A-Za-z][A-Za-z0-9_.-]{3,79})`",d["text"]))):
            parts=words(label)
            if len(parts)<2 or len(parts)>6 or any(not p for p in parts):continue
            key=label.casefold()
            if key in anchors:continue
            exact=re.compile(r"(?<![A-Za-z0-9_.-])"+re.escape(label)+r"(?![A-Za-z0-9_.-])",re.IGNORECASE)
            if any(exact.search(other["text"]) for other in docs if other["id"]!=d["id"]):continue
            check(exact.search(d["text"]) is not None,"anchor absence")
            anchors.add(key);base=sha((d["id"]+"|"+label).encode())
            for kind,query in [("literal",label),("spaced"," ".join(parts))]:
                for variant in ("present","missing"):
                    rows.append({"id":base+":"+kind+":"+variant,"queryKind":kind,"query":query,"gold":d["id"] if variant=="present" else None,
                                 "candidateIds":[x["id"] for x in docs if variant=="present" or x["id"]!=d["id"]]})
    check(len(anchors)>=12 and len(rows)==4*len(anchors),"fixture coverage")
    return {"schema":"butler.technical-document-anchor-diagnostic/v1","sourceRevision":REV,"scope":"exact unique publisher inline identifier location; not semantic relevance",
            "trainingEligible":False,"documents":docs,"anchorGroups":len(anchors),"rows":rows}
if __name__=="__main__":
    check(len(sys.argv)==2,"usage: freeze_technical_document_ranking.py NEW_OUTPUT")
    with open(sys.argv[1],"x",encoding="utf-8") as f:f.write(json.dumps(build(),ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n")

#!/usr/bin/env python3
"""Read three fixed public W3C accessibility explanations; no arbitrary URLs.
Retain a digest of the selected evidence section, original summaries and product links.
No full HTML/section text is stored or emitted.
"""
from html.parser import HTMLParser
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from hashlib import sha256
from datetime import datetime, timezone
import json, re

SOURCES = (
    {"id":"focus-appearance","criterion":"2.4.13","terms":("2 css pixel","3:1"),
     "summary":"The enhanced criterion evaluates the visible focus indicator against its area and focused/unfocused pixel contrast, subject to stated exceptions.",
     "products":[{"owner":"SalesSquad/newcomp","evidence":"https://github.com/SalesSquad/newcomp/pull/49","observed":"Cold FAQ keyboard use 0/4 to 4/4; focus remains a separate visual measurement.","state":"scoped_browser_evidence"},
                 {"owner":"SalesSquad/design-studio","evidence":"https://github.com/SalesSquad/design-studio/pull/120","observed":"Review fixture retry focus 0/4 to 12/12; product controller unchanged.","state":"fixture_only"}]},
    {"id":"target-size-enhanced","criterion":"2.5.5","terms":("44 by 44","except"),
     "summary":"The enhanced pointer-target criterion uses 44 by 44 CSS pixels, with specified equivalent, inline, user-agent and essential exceptions.",
     "products":[{"owner":"SalesSquad/taimivideogen","evidence":"https://github.com/SalesSquad/taimivideogen/pull/148","observed":"Mobile Undo/Redo/Save restored to 44px in tested views; other controls not assessed.","state":"scoped_browser_evidence"}]},
    {"id":"animation-from-interactions","criterion":"2.3.3","terms":("disabled","essential"),
     "summary":"Interaction-triggered motion should be disableable unless indispensable to the function or information.",
     "products":[{"owner":"SalesSquad/design-studio","evidence":"https://github.com/SalesSquad/design-studio/pull/120","observed":"Reduced-motion checks on the local review fixture made no Rive requests.","state":"fixture_only"},
                 {"owner":"SalesSquad/taika-motion-cloud","evidence":"https://github.com/SalesSquad/taika-motion-cloud/pull/4","observed":"Tested reduced-motion handling and corrected detached animated accents; separate craft hold.","state":"scoped_browser_evidence"}]}
)
MAX_BYTES = 1024*1024
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

class CriterionParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heading=None
        self.heading_parts=[]
        self.h1=[]
        self.section=[]
        self.active=False
        self.done=False
        self.hidden=0
    def handle_starttag(self, tag, attrs):
        if tag in ("script","style"): self.hidden+=1
        if tag in ("h1","h2"):
            if tag=="h2" and self.active:
                self.active=False
                self.done=True
            self.heading=tag; self.heading_parts=[]
    def handle_data(self, data):
        if self.hidden:return
        if self.heading:self.heading_parts.append(data)
        elif self.active:self.section.append(data)
    def handle_endtag(self, tag):
        if tag in ("script","style"): self.hidden=max(0,self.hidden-1)
        if tag==self.heading:
            h=" ".join(" ".join(self.heading_parts).split())
            if tag=="h1": self.h1.append(h)
            if tag=="h2" and h.startswith("Success Criterion") and not self.done:
                self.active=True
            self.heading=None
            self.heading_parts=[]

def observe_html(spec, raw):
    if len(raw)>MAX_BYTES: raise ValueError("document too large")
    parser=CriterionParser()
    parser.feed(raw.decode("utf-8",errors="strict"))
    headings=" ".join(parser.h1)
    section=" ".join(" ".join(parser.section).split())
    compact=section.casefold()
    if spec["criterion"] not in headings or len(section)<40 or any(t not in compact for t in spec["terms"]):
        raise ValueError("expected named criterion and evidence markers not found")
    return {"source_id":spec["id"],"criterion":spec["criterion"],
            "source_url":"https://www.w3.org/WAI/WCAG22/Understanding/"+spec["id"]+".html",
            "locator":"Success Criterion (SC) section",
            "source_sha256":sha256(raw).hexdigest(),
            "section_sha256":sha256(section.encode()).hexdigest(),
            "source_kind":"informative_w3c_explanation",
            "summary":spec["summary"],"product_links":spec["products"],
            "full_document_read":True,"specific_section_markers_verified":True,
            "conformance_certified":False,"raw_full_text_retained":False}
def live_get(url):
    req=Request(url,headers={"User-Agent":"ButlerDesignResearch/0.1","Accept":"text/html"})
    with build_opener(NoRedirect()).open(req,timeout=15) as r:
        if r.status!=200 or r.headers.get_content_type()!="text/html":raise ValueError("unexpected source response")
        raw=r.read(MAX_BYTES+1)
        if len(raw)>MAX_BYTES:raise ValueError("document too large")
        return raw
def research(get=live_get):
    rows=[]
    for spec in SOURCES:
        url="https://www.w3.org/WAI/WCAG22/Understanding/"+spec["id"]+".html"
        try:
            row=observe_html(spec,get(url))
            row["status"]="section_observed"
        except (ValueError, OSError, HTTPError) as e:
            row={"source_id":spec["id"],"source_url":url,"status":"unavailable",
                 "reason":type(e).__name__,"full_document_read":False,
                 "conformance_certified":False,"product_links":spec["products"]}
        row["observed_at"]=datetime.now(timezone.utc).isoformat()
        rows.append(row)
    return {"schema":"butler.design-source-evidence/v1","scope":"three fixed public design accessibility documents",
            "sources":rows,"no_conformance_claim":True}
if __name__=="__main__":
    result=research()
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if any(r["status"]!="section_observed" for r in result["sources"]):raise SystemExit(2)

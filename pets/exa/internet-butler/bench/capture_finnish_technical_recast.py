"""Direct fixed official Python-doc capture for the frozen query fixture.

No web search provider or links followed beyond the five named HTTPS pages.
Raw publisher text remains task-local, not a retained training corpus.
"""
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen
import json
import sys

SKIP={"script","style","noscript","nav","header","footer"}
LIMIT=2_000_000
TEXT_LIMIT=100_000


class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skipped=[]
        self.parts=[]
    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.skipped.append(tag)
    def handle_endtag(self, tag):
        if self.skipped and tag==self.skipped[-1]:
            self.skipped.pop()
    def handle_data(self, data):
        if not self.skipped:
            value=" ".join(data.split())
            if value:
                self.parts.append(value)


def digest(raw):
    return sha256(raw).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def main():
    fixture=Path(sys.argv[1]); target=Path(sys.argv[2])
    plan=json.loads(fixture.read_bytes())
    docs=[]; observations=[]
    for source in plan["sources"]:
        url=source["url"]
        require(urlparse(url).scheme=="https" and urlparse(url).hostname=="docs.python.org","official page only")
        with urlopen(Request(url,headers={"User-Agent":"Private-local-technical-doc-evaluation/1.0"}),
                     timeout=25) as response:
            final=response.geturl()
            require(urlparse(final).scheme=="https" and urlparse(final).hostname=="docs.python.org","unexpected redirect")
            require(response.status==200 and response.headers.get_content_type()=="text/html","official HTML")
            raw=response.read(LIMIT+1)
        require(len(raw)<=LIMIT,"bounded page")
        parser=Text();parser.feed(raw.decode("utf-8",errors="strict"))
        full=" ".join(parser.parts)
        text=full[:TEXT_LIMIT]
        hits=text.casefold().count(source["anchor"].casefold())
        require(hits>0,"source literal absent: "+source["id"])
        docs.append({"id":source["id"],"text":text})
        observations.append({"id":source["id"],"url":url,"finalUrl":final,
                             "rawSha256":digest(raw),"textSha256":digest(text.encode()),
                             "rawBytes":len(raw),"textCharacters":len(text),
                             "fullTextCharacters":len(full),"truncated":len(full)>len(text),
                             "literalAnchorOccurrences":hits,
                             "observedUTC":datetime.now(timezone.utc).isoformat()})
    require(len(docs)==5,"five fixed sources required")
    target.write_text(json.dumps({"fixtureSha256":digest(fixture.read_bytes()),"docs":docs,"sources":observations}),encoding="utf-8")


if __name__=="__main__":
    main()

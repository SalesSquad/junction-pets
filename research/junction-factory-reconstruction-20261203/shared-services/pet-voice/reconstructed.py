"""Independent offline reconstruction of pet-voice scene.check_line's deterministic checks."""
import re, difflib
TAG=re.compile(r"\[[^\]]{1,24}\]"); STAGE=re.compile(r"\([^)]{1,40}\)|\*[^*]{1,40}\*")
PRAISE=re.compile(r"^(great|good|nice|exactly|absolutely|totally|that('s| is| sounds) (great|good|solid|smart)|sounds (good|great|solid)|i love|love (it|that)|juuri näin|hyvä idea|mahtava|loistava|hienoa|das (ist|sind) (gut|toll|super)|gute idee|det lyder|god idé|いいですね|素晴らしい|perfect|brilliant|wonderful)",re.I)
BUZZ=re.compile(r"\b(leverag\w*|seamless\w*|robust\w*|ensur\w*|optimi[sz]\w*|streamlin\w*|harness\w*|cutting[- ]edge|delv\w*|empower\w*|synerg\w*)\b",re.I)
PHYSICAL=re.compile(r"\b(gestur\w*|point\w*|star(e|es|ing)|looks?|looking|lean\w*|typ(ing|es)|grab\w*|walk\w*|nod\w*|shrug\w*|crouch\w*|adjust\w*|wav(es|ing)|glanc\w*|scratch\w*|sit(s|ting)?|stand(s|ing)?|hands?|eyes?|fingers?)\b",re.I)
SCRIPTS={"ja":r"[぀-ヿ一-鿿]","ko":r"[가-힯]","el":r"[Ͱ-Ͽ]","hi":r"[ऀ-ॿ]"}
def words(s):
 cjk=len(re.findall(r"[぀-ヿ一-鿿가-힯]",TAG.sub("",s))); n=len(TAG.sub("",s).split()); return n+cjk/2.5 if cjk else float(n)
def norm(s): return ''.join(c for c in s.casefold() if c.isalnum())
def check_line(line,direction='',lang='en-US',history=(),anchors=(),catchphrases=()):
 clean=TAG.sub('',line).strip(); out=[]
 if not clean:return ['empty line']
 if words(clean)>30:out.append('too long (over 30 words)')
 if any(difflib.SequenceMatcher(None,norm(a),norm(clean)).ratio()>.8 for a in anchors):out.append('reuses an example line')
 if any(cp.casefold() in clean.casefold() and any(cp.casefold() in h.casefold() for h in history) for cp in catchphrases):out.append('catchphrase already used in this scene')
 if len(TAG.findall(line))>1:out.append('more than one voice tag')
 if TAG.search(line) and any(TAG.search(h) for h in list(history)[-2:]):out.append('voice tag budget: at most one tag per three lines')
 if STAGE.search(clean):out.append('stage direction inside the spoken line')
 if PRAISE.match(clean):out.append('opens with praise or validation')
 if BUZZ.search(clean):out.append('buzzword')
 if clean.endswith(('?','？')) and sum(h.rstrip().endswith(('?','？')) for h in list(history)[-3:])>=2:out.append('too many questions in a row')
 if PHYSICAL.search(direction or ''):out.append('voice direction describes body movement; it must be vocal (pace, volume, pitch, emotion)')
 letters=[c for c in clean if c.isalpha()]; script=SCRIPTS.get(lang.split('-')[0])
 if script and letters and len(re.findall(script,clean)) < .5*len(letters):out.append("not written in the language's native script")
 if not script and letters and sum(ord(c)>0x24f for c in letters)>.2*len(letters):out.append('unexpected script for the language')
 return out

"""Independent, bounded reconstruction of the source request contract."""
import hashlib, json, re

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
def digest(value): return hashlib.sha256(canonical(value).encode()).hexdigest()
def _text(value, limit=160):
    if not isinstance(value,str) or not value or len(value)>limit or value.strip()!=value or any(ord(c)<32 for c in value): raise ValueError("INVALID_INPUT")
def validate_request(x):
    if not isinstance(x,dict) or set(x)-{'schemaVersion','requestId','sessionId','mode','query','observationRef','observationSha256','targetId'}: raise ValueError('INVALID_INPUT')
    if x.get('schemaVersion')!=1 or x.get('mode') not in ('inspect','find','verify'): raise ValueError('INVALID_INPUT')
    for k in ('requestId','sessionId'): _text(x.get(k))
    _text(x.get('query'),400)
    if x['mode']=='find':
        if 'observationRef' in x or 'observationSha256' in x: raise ValueError('INVALID_INPUT')
    else:
        _text(x.get('observationRef'))
        if not isinstance(x.get('observationSha256'),str) or not re.fullmatch('[a-f0-9]{64}',x['observationSha256']): raise ValueError('INVALID_INPUT')
    if x['mode']=='verify': _text(x.get('targetId'))
    elif 'targetId' in x: raise ValueError('INVALID_INPUT')
    return json.loads(json.dumps(x))

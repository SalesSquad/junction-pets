"""Bind structured, owner-admitted JSON scalars to exact Butler evidence citations.

A schema owner supplies the path-to-scope mapping. This module does not admit
documents, infer a schema from prose, or check whether a factual receipt is true.
"""
from dataclasses import dataclass
import json
import re

from portfolio_grounding import EvidenceIndex, Observation, Scope, hex_digest, sha, MAX_SPAN_BYTES

MAX_JSON_BYTES = 256 * 1024
MAX_FILES = 32
MAX_BINDINGS = 4096
MAX_NODES = 32000
MAX_DEPTH = 24
WS = re.compile(r'[ \t\r\n]*')
SAFE_INT = 9007199254740991


@dataclass(frozen=True)
class FieldBinding:
    scope: Scope
    source_sha256: str
    path: tuple[str | int, ...]


def canonical(value):
    """Do not coerce types, units, decimal precision or text normalization."""
    if type(value) is str and 0 < len(value) <= 4800:
        value.encode('utf-8', errors='strict')
        return json.dumps(value, ensure_ascii=False)
    if type(value) is bool or type(value) is int and -SAFE_INT <= value <= SAFE_INT:
        return json.dumps(value)
    raise ValueError('unsupported exact scalar')


def scalar_offsets(raw):
    if not isinstance(raw, bytes) or not 1 <= len(raw) <= MAX_JSON_BYTES:
        raise ValueError('invalid JSON bytes')
    text = raw.decode('utf-8', errors='strict')
    utf8 = [0]
    for ch in text:
        utf8.append(utf8[-1] + len(ch.encode('utf-8')))
    out = {}
    visited = 0

    def reject_constant(_):
        raise ValueError('nonstandard JSON constant')

    # Decimal tokens remain parseable but cannot be bound as exact scalars.
    decoder = json.JSONDecoder(parse_float=lambda _: None, parse_constant=reject_constant)

    def ws(i):
        return WS.match(text, i).end()

    def char(i):
        return text[i:i+1]

    def value_at(i, path):
        nonlocal visited
        visited += 1
        if visited > MAX_NODES or len(path) > MAX_DEPTH:
            raise ValueError('JSON structure budget exceeded')
        i = ws(i)
        c = char(i)
        if c and c in '{[':
            obj = c == '{'
            closing = '}' if obj else ']'
            i = ws(i+1)
            if char(i) == closing:
                return i+1
            keys = set()
            j = 0
            while True:
                if obj:
                    if char(i) != '"':
                        raise ValueError('expected JSON key')
                    k, i = decoder.raw_decode(text, i)
                    k.encode('utf-8', errors='strict')
                    if k in keys:
                        raise ValueError('duplicate JSON key')
                    keys.add(k)
                    i = ws(i)
                    if char(i) != ':':
                        raise ValueError('expected key separator')
                    i += 1
                else:
                    k = j
                    j += 1
                i = ws(value_at(i, path+(k,)))
                sep = char(i)
                if sep == closing:
                    return i+1
                if sep != ',':
                    raise ValueError('expected JSON element separator')
                i = ws(i+1)

        value, end = decoder.raw_decode(text, i)
        if type(value) is str:
            value.encode('utf-8', errors='strict')
        if type(value) in (str, bool, int):
            out[path] = (value, utf8[i], utf8[end])
        return end

    end = ws(value_at(0, ()))
    if end != len(text):
        raise ValueError('unexpected suffix')
    return out


class StructuredEvidence:
    """One local compilation of existing approved source and schema-owner pins."""
    def __init__(self, documents, bindings, *, unresolved_scopes=()):
        if not isinstance(documents, dict) or len(documents) > MAX_FILES:
            raise ValueError('invalid admitted documents')
        indexes, active, observed, seen = {}, {}, [], set()
        if not isinstance(unresolved_scopes, (tuple, list, set, frozenset)) or len(unresolved_scopes) > MAX_BINDINGS or any(
            not isinstance(scope, Scope) for scope in unresolved_scopes
        ):
            raise ValueError('invalid explicitly unresolved scopes')
        unresolved = set(unresolved_scopes); self._unresolved = unresolved
        for b in bindings:
            if len(seen) >= MAX_BINDINGS or not isinstance(b, FieldBinding) or not isinstance(b.scope, Scope):
                raise ValueError('invalid field binding')
            if not isinstance(b.path, tuple) or not 1 <= len(b.path) <= MAX_DEPTH or any(
                not (type(x) is str and len(x) <= 256 or type(x) is int and 0 <= x < MAX_NODES)
                for x in b.path
            ) or not hex_digest(b.source_sha256):
                raise ValueError('invalid source selector')
            ident = (b.scope, b.source_sha256, b.path)
            if ident in seen:
                raise ValueError('duplicate field binding')
            seen.add(ident)
            key = (b.scope.tenant, b.source_sha256)
            raw = documents.get(key)
            if key not in indexes:
                spans = scalar_offsets(raw)
                if sha(raw) != b.source_sha256:
                    raise ValueError('document pin mismatch')
                indexes[key] = spans
                active[key] = raw
            row = indexes[key].get(b.path)
            if row is None:
                # Missing or non-scalar approved fields cannot authorize a verdict.
                unresolved.add(b.scope)
                continue
            value, start, end = row
            try:
                encoded = canonical(value)
            except ValueError:
                unresolved.add(b.scope)
                continue
            if len(encoded) > 6000 or end - start > MAX_SPAN_BYTES:
                unresolved.add(b.scope)
                continue
            observed.append(Observation(b.scope, encoded, b.source_sha256, start, end, sha(raw[start:end])))
        self._index = EvidenceIndex(active, observed)

    def evaluate(self, scope, claimed, ranker=None):
        try:
            verified_claim = canonical(claimed)
        except ValueError:
            return EvidenceIndex._result('abstain', 'unsupported_exact_scalar', [])
        if len(verified_claim) > 6000:
            return EvidenceIndex._result('abstain', 'unsupported_exact_scalar', [])
        if not isinstance(scope, Scope):
            raise ValueError('invalid claim scope')
        if scope in self._unresolved:
            return EvidenceIndex._result('unknown', 'incomplete_bound_scope', [])
        return self._index.evaluate(scope, verified_claim, ranker)

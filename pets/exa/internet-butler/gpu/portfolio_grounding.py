"""Research-only typed evidence binding; never a source-admission or release authority.

Callers must supply an already authorized, reviewed observation set. A matching
hash proves byte identity, not that the observation's semantic label is true.
The optional ranker can order scoped spans; it cannot change the exact verdict.
"""
from dataclasses import dataclass
from collections import defaultdict
import hashlib
import math
import re

MAX_SOURCE_BYTES = 1_000_000
MAX_OBSERVATIONS = 100_000
MAX_SPAN_BYTES = 24_000
MAX_TOTAL_BYTES = 64 * 1024 * 1024
MAX_CANDIDATES = 256


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def hex_digest(value, lengths=(64,)):
    return isinstance(value, str) and len(value) in lengths and re.fullmatch(r'[0-9a-f]+', value) is not None


@dataclass(frozen=True)
class Scope:
    tenant: str
    entity: str
    revision: str
    field: str
    kind: str
    unit: str

    def __post_init__(self):
        for value in (self.tenant, self.entity, self.field, self.kind, self.unit):
            if not isinstance(value, str) or not value.strip() or len(value) > 256:
                raise ValueError('invalid scope')
        if not hex_digest(self.revision, (40, 64)):
            raise ValueError('revision must be immutable')


@dataclass(frozen=True)
class Observation:
    scope: Scope
    value: str
    source_sha256: str
    start: int
    end: int
    span_sha256: str


class EvidenceIndex:
    def __init__(self, documents, observations):
        # Document identity is tenant-scoped even when byte contents are equal.
        self._facts = defaultdict(list)
        seen = set()
        source_bytes = span_bytes = 0
        for i, obs in enumerate(observations):
            if i >= MAX_OBSERVATIONS:
                raise ValueError('observation budget exceeded')
            if not isinstance(obs, Observation) or not isinstance(obs.scope, Scope):
                raise ValueError('invalid observation')
            if not isinstance(obs.value, str) or not obs.value or len(obs.value) > 6000:
                raise ValueError('invalid reviewed value')
            if not hex_digest(obs.source_sha256) or not hex_digest(obs.span_sha256):
                raise ValueError('invalid digest')
            key = (obs.scope.tenant, obs.source_sha256)
            raw = documents.get(key)
            if not isinstance(raw, bytes) or len(raw) > MAX_SOURCE_BYTES:
                raise ValueError('missing or oversized admitted document')
            if key not in seen:
                source_bytes += len(raw)
                if source_bytes > MAX_TOTAL_BYTES:
                    raise ValueError('source budget exceeded')
                if sha(raw) != obs.source_sha256:
                    raise ValueError('source digest mismatch')
                seen.add(key)
            if type(obs.start) is not int or type(obs.end) is not int or not 0 <= obs.start < obs.end <= len(raw):
                raise ValueError('invalid byte span')
            span_bytes += obs.end - obs.start
            if obs.end - obs.start > MAX_SPAN_BYTES or span_bytes > MAX_TOTAL_BYTES:
                raise ValueError('span budget exceeded')
            span = raw[obs.start:obs.end]
            if sha(span) != obs.span_sha256:
                raise ValueError('span digest mismatch')
            try:
                text = span.decode('utf-8', errors='strict')
            except UnicodeDecodeError as exc:
                raise ValueError('span is not complete UTF-8') from exc
            self._facts[obs.scope].append((obs, text))

    def evaluate(self, scope, claimed, ranker=None):
        if not isinstance(scope, Scope) or not isinstance(claimed, str) or not claimed or len(claimed) > 6000:
            raise ValueError('invalid claim')
        rows = self._facts.get(scope, ())
        if not rows:
            return self._result('unknown', 'no_exact_scope', [])
        # Never truncate before checking conflict. Over-budget scopes abstain.
        if len(rows) > MAX_CANDIDATES:
            return self._result('abstain', 'scope_budget', [])
        values = {obs.value for obs, _ in rows}
        if len(values) != 1:
            return self._result('unknown', 'conflicting_observations', [])
        verdict = 'supported' if claimed in values else 'contradicted'
        ordered = sorted(rows, key=lambda x: (x[0].source_sha256, x[0].start, x[0].end))
        if ranker is not None:
            try:
                from itertools import islice
                scores = list(islice(ranker(claimed, tuple(text for _, text in ordered)), len(ordered)+1))
                if len(scores) != len(ordered) or any(type(s) not in (int, float) or not math.isfinite(s) for s in scores):
                    raise ValueError('invalid score')
            except Exception:
                return self._result('abstain', 'invalid_ranker', [])
            ordered = [row for _, row in sorted(zip(scores, ordered), key=lambda x: -x[0])]
        citations = list(dict.fromkeys((o.source_sha256, o.start, o.end, o.span_sha256) for o, _ in ordered))
        return self._result(verdict, 'exact_reviewed_observation', citations)

    @staticmethod
    def _result(verdict, reason, citations):
        return {'verdict': verdict, 'reason': reason, 'citations': citations,
                'advisoryOnly': True, 'productionEligible': False}


def encoder_span_ranker(question, model_path, model_sha256):
    """Opt-in local ranking of already verified spans, not a decision provider.

    Return known-vs-unknown log odds from the existing typed encoder, not a
    calibrated confidence. EvidenceIndex retains all citations and the verdict.
    """
    from typed_encoder import load_model, prepare_source, score_prepared
    from typed_shadow import compile_question
    from scipy.special import logsumexp
    if not isinstance(question, str) or not question.strip() or len(question) > 6000:
        raise ValueError('invalid ranking question')
    if not hex_digest(model_sha256):
        raise ValueError('explicit model digest required')
    p, _ = load_model(model_path, expected_sha256=model_sha256)

    def rank(claimed, spans):
        q = compile_question({'name': 'rank', 'kind': 'yesno',
                              'instructions': question + '\nClaimed value: ' + claimed})
        if not isinstance(spans, tuple) or not 1 <= len(spans) <= MAX_CANDIDATES:
            raise ValueError('invalid ranking span count')
        for span in spans:
            z = score_prepared(p, prepare_source(p, span), span, q['question'], q['options'])
            value = float(logsumexp(z[:2]) - z[2])
            if not math.isfinite(value):
                raise ValueError('invalid encoder ranking score')
            yield value

    return rank

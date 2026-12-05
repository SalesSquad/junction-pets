"""Opt-in ranking of already scope-bound Butler evidence, never authority.

The caller admits the lexical corpus and checkpoint for this tenant. Fit IDF
only on the authorized training corpus, never on a test or query candidate set.
EvidenceIndex must resolve absence, conflict and budget before calling rank.
"""
import math
from itertools import islice
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from typed_encoder import load_model, prepare_source, score_prepared
from portfolio_grounding import MAX_CANDIDATES, hex_digest

PROMPT = 'Which passage is annotated evidence for this statement?'
MAX_CORPUS = 4096
MAX_CORPUS_BYTES = 8 * 1024 * 1024
MAX_TEXT_BYTES = 24000


def checked_text(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit or len(value.encode('utf-8')) > MAX_TEXT_BYTES:
        raise ValueError('invalid bounded ranking text')
    return value


def checked_scores(values, count):
    a = np.asarray(values)
    if a.shape != (count,) or a.dtype.kind not in 'fiu' or not np.isfinite(a).all():
        raise ValueError('invalid rank channel')
    with np.errstate(over="ignore", invalid="ignore"):
        a = a.astype(np.float64)
    if not np.isfinite(a).all():
        raise ValueError('unrepresentable rank channel')
    return a


def reciprocal_ranks(scores):
    """Equal scores get equal competition rank, including all-zero channels."""
    a = checked_scores(scores, len(scores))
    if not 1 <= len(a) <= MAX_CANDIDATES:
        raise ValueError('invalid candidate count')
    # Counting strictly larger scores makes the result permutation-equivariant.
    ranks = 1 + np.sum(a[:, None] < a[None, :], axis=1)
    return 1.0 / (60.0 + ranks)


def fusion(channels, weights):
    if not isinstance(weights, (tuple, list)) or len(weights) != 3 or any(type(w) not in (int,float) or not math.isfinite(w) or not 0 <= w <= 1 for w in weights) or not math.isclose(sum(weights), 1.0, rel_tol=0, abs_tol=1e-12):
        raise ValueError('invalid fusion weights')
    if len(channels) != 3:
        raise ValueError('invalid channel count')
    count = len(channels[0])
    if not 1 <= count <= MAX_CANDIDATES:
        raise ValueError('invalid candidate count')
    # Validate even zero-weight channels; malformed semantic results must not
    # silently masquerade as successfully evaluated hybrid evidence.
    return sum(w * reciprocal_ranks(checked_scores(a, count)) for w, a in zip(weights, channels))


class HybridRanker:
    def __init__(self, corpus, model_path, model_sha256, weights=(.5,.25,.25)):
        if not hex_digest(model_sha256):
            raise ValueError('explicit model digest required')
        fusion(([0.], [0.], [0.]), weights)
        if isinstance(corpus, (str, bytes)):
            raise ValueError('invalid corpus')
        texts = list(islice(iter(corpus), MAX_CORPUS + 1))
        if not 1 <= len(texts) <= MAX_CORPUS:
            raise ValueError('invalid corpus size')
        total = 0
        for text in texts:
            checked_text(text, MAX_TEXT_BYTES)
            total += len(text.encode('utf-8'))
            if total > MAX_CORPUS_BYTES:
                raise ValueError('corpus budget exceeded')
        self._char = TfidfVectorizer(analyzer='char_wb', ngram_range=(2,4), sublinear_tf=True, max_features=100000).fit(texts)
        self._word = TfidfVectorizer(analyzer='word', ngram_range=(1,2), sublinear_tf=True, max_features=100000, token_pattern=r'(?u)\b\w+\b').fit(texts)
        self._weights = tuple(weights)
        self._model, _ = load_model(model_path, expected_sha256=model_sha256)

    def channels(self, question, spans):
        checked_text(question, 6000)
        if not isinstance(spans, tuple) or not 1 <= len(spans) <= MAX_CANDIDATES:
            raise ValueError('invalid ranking candidate count')
        for span in spans:
            checked_text(span, MAX_TEXT_BYTES)
        # Fit once per explicitly admitted corpus; transform only on query.
        def sparse(vec):
            return np.asarray(vec.transform(spans).multiply(vec.transform([question])).sum(1)).ravel()
        semantic = score_prepared(self._model, prepare_source(self._model, question), question, PROMPT, spans)
        return tuple(checked_scores(a,len(spans)) for a in (sparse(self._char), sparse(self._word), semantic))

    def for_question(self, question):
        checked_text(question, 6000)
        def rank(_claimed, spans):
            # Exact value and scope have already been checked by EvidenceIndex.
            # Rank only the text passages supplied by that index. Do not mix
            # claimed values into the passage relevance question.
            return [float(v) for v in fusion(self.channels(question, spans), self._weights)]
        return rank

"""Research-only adapter: reviewed repair passages to existing typed-encoder rows.
No automatic label inference, source authorization, training or promotion.
Caller owns document admission and independent adjudication.
"""
import hashlib

SPLITS = ('train', 'dev', 'cal', 'test')
MAX_ROWS = 100_000
MAX_BYTES = 64 * 1024 * 1024


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def text(value, limit):
    return isinstance(value, str) and 0 < len(value) <= limit and bool(value.strip())


def prepare(splits, documents):
    """Use only explicitly reviewed labels; return in-memory research rows.

    documents: {sha256: bytes}; splits: four lists of source-bound reviews.
    Review provenance is a caller assertion, not independently authenticated.
    No reading files, collecting receipts, or invoking the trainer.
    """
    require(isinstance(splits, dict) and set(splits) == set(SPLITS), 'four splits required')
    require(isinstance(documents, dict), 'documents required')
    families, sources, spans, verified, ids, questions = {}, {}, {}, set(), set(), set()
    result = {k: [] for k in SPLITS}
    provenance = {k: [] for k in SPLITS}
    total = size = 0
    for split in SPLITS:
        reviews = splits[split]
        require(isinstance(reviews, list) and reviews, 'empty split')
        for row in reviews:
            total += 1
            require(total <= MAX_ROWS and isinstance(row, dict) and set(row) == {
                'id', 'family', 'review_id', 'source_sha256', 'claim', 'options', 'gold'}, 'invalid review')
            cid, family, review, source, claim, opts, gold = (row[k] for k in (
                'id', 'family', 'review_id', 'source_sha256', 'claim', 'options', 'gold'))
            require(all(text(v, 256) for v in (cid, family, review)) and cid not in ids, 'invalid review identity')
            require(text(source, 64) and len(source) == 64 and text(claim, 6000), 'invalid source or claim')
            require(families.setdefault(family, split) == split and sources.setdefault(source, (split, family)) == (split, family), 'source family leakage')
            raw = documents.get(source)
            require(isinstance(raw, bytes) and 0 < len(raw) <= 1_000_000, 'missing document')
            if source not in verified:
                size += len(raw)
                require(size <= MAX_BYTES and digest(raw) == source, 'document budget or digest')
                verified.add(source)
            require(isinstance(opts, list) and 2 <= len(opts) <= 32 and isinstance(gold, list) and gold and all(type(g) is int and 0 <= g < len(opts) for g in gold) and len(set(gold)) == len(gold), 'invalid options or gold')
            passages, local = [], set()
            for opt in opts:
                require(isinstance(opt, dict) and set(opt) == {'start', 'end', 'sha256'}, 'invalid span')
                a, b, h = opt['start'], opt['end'], opt['sha256']
                require(type(a) is int and type(b) is int and 0 <= a < b <= len(raw) and b-a <= 24_000, 'invalid byte span')
                passage = raw[a:b]
                require(digest(passage) == h, 'span digest mismatch')
                value = passage.decode('utf-8', 'strict').strip()
                require(text(value, 6000), 'invalid passage')
                norm = digest(' '.join(value.split()).casefold().encode())
                require(norm not in local and spans.setdefault(norm, split) == split, 'duplicate or cross-split passage')
                local.add(norm)
                passages.append(value)
                size += len(passage)
                require(size <= MAX_BYTES, 'passage budget exceeded')
            q = (source, digest(' '.join(claim.split()).casefold().encode()))
            require(q not in questions, 'duplicate source claim')
            ids.add(cid); questions.add(q)
            result[split].append({'source': claim, 'question': 'Which passage is annotated evidence for this statement?',
                'options': passages, 'gold': list(gold), 'cluster': family})
            provenance[split].append({'id': cid, 'family': family, 'review_id': review,
                'source_sha256': source, 'claim_sha256': digest(claim.encode()),
                'options': [dict(opt) for opt in opts], 'gold': list(gold)})
    return {'rows': result, 'provenance': provenance, 'advisoryOnly': True, 'trainingAdmitted': False, 'productionEligible': False}

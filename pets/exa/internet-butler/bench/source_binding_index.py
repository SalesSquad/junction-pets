"""Read-only exact lookup over independently pinned Git-root metadata."""
import hashlib
import json
import re
from pathlib import Path

SHA = re.compile(r'[0-9a-f]{40}')
HEX = re.compile(r'[0-9a-f]{64}')
REPO = re.compile(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+')
SCHEMA = 'butler.git-root-provenance/v1'
MAX_BYTES = 4 * 1024 * 1024


def _pairs(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError('duplicate JSON key')
        out[k] = v
    return out


def _ref(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _path(path):
    return (isinstance(path, str) and 0 < len(path) <= 120 and path not in ('.', '..')
            and '/' not in path and '\\' not in path and not any(ord(c)<32 for c in path))


class SourceBindingIndex:
    def __init__(self, path, expected_sha256):
        if not _ref(HEX, expected_sha256):
            raise ValueError('independent source pin required')
        with Path(path).open('rb') as f:
            raw = f.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES or hashlib.sha256(raw).hexdigest() != expected_sha256:
            raise ValueError('source snapshot pin mismatch')
        data = json.loads(raw, object_pairs_hook=_pairs)
        if not isinstance(data, dict) or data.get('schema') != SCHEMA:
            raise ValueError('source snapshot schema mismatch')
        records = data.get('records')
        if not isinstance(records, list) or not 1 <= len(records) <= 256:
            raise ValueError('bounded source records required')
        self._index = {}
        seen = set()
        for r in records:
            repo, rev, tree = r['repo'], r['commit'], r['tree']
            if not _ref(REPO, repo) or not _ref(SHA, rev) or not _ref(SHA, tree):
                raise ValueError('invalid repository identity')
            key = (repo.lower(), rev)
            if key in seen:
                raise ValueError('ambiguous repository revision')
            seen.add(key)
            entries = r['entries']
            if not isinstance(entries, list) or len(entries) > 4096:
                raise ValueError('bounded root entries required')
            for e in entries:
                path, blob, mode = e['path'], e['blob'], e['mode']
                if not _path(path) or not _ref(SHA, blob) or type(mode) is not int or mode not in (33188, 33261):
                    raise ValueError('invalid regular root entry')
                k = (*key, path)
                if k in self._index:
                    raise ValueError('ambiguous root path')
                self._index[k] = (tree, blob, mode)
        self.snapshot_sha256 = expected_sha256

    def lookup(self, repo, commit, path):
        if not _ref(REPO, repo) or not _ref(SHA, commit) or not _path(path):
            raise ValueError('invalid lookup identity')
        base = {'repo': repo.lower(), 'commit': commit, 'path': path,
                'snapshot_sha256': self.snapshot_sha256, 'execution_verified': False}
        fact = self._index.get((repo.lower(), commit, path))
        if fact is None:
            return {**base, 'status': 'not_observed'}
        tree, blob, mode = fact
        return {**base, 'status': 'observed', 'tree': tree, 'blob': blob, 'mode': mode}

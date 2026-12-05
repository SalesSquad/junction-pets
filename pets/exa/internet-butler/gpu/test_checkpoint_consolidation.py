"""Regression: keep atomic writes while admitting one pinned byte snapshot."""
import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import typed_encoder as enc


class Consolidation(unittest.TestCase):
    def test_invalid_or_oversized_write_keeps_previous_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'model.json'
            weights = enc.init(91)
            enc.save_model(path, weights, {})
            original = path.read_bytes()
            for bad in (dict(weights, v=np.zeros(1)), dict(weights, v=np.full(enc.HIDDEN, 1e100)),
                        dict(weights, v=np.full(enc.HIDDEN, np.nan)), dict(weights, v=np.zeros(enc.HIDDEN, complex))):
                with self.assertRaises(ValueError):
                    enc.save_model(path, bad, {})
                self.assertEqual(path.read_bytes(), original)
            with self.assertRaises(ValueError):
                enc.save_model(path, weights, {'oversized': 'x' * (4 * 1024 * 1024)})
            self.assertEqual(path.read_bytes(), original)
            self.assertEqual(list(Path(directory).iterdir()), [path])

    def test_replace_failure_keeps_previous_bytes_and_removes_temp(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'model.json'
            enc.save_model(path, enc.init(91), {})
            original = path.read_bytes()
            with patch.object(enc.os, 'replace', side_effect=OSError('fixture')):
                with self.assertRaises(OSError):
                    enc.save_model(path, enc.init(92), {})
            self.assertEqual(path.read_bytes(), original)
            self.assertEqual(list(Path(directory).iterdir()), [path])

    def test_read_hash_and_parse_are_same_snapshot(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'model.json'
            weights = enc.init(91)
            enc.save_model(path, weights, {})
            raw = path.read_bytes()
            sha = hashlib.sha256(raw).hexdigest()
            original_open = Path.open
            seen = []
            class Once:
                def __enter__(self): return self
                def __exit__(self, *exc): return False
                def read(self, n):
                    seen.append(n)
                    if len(seen) != 1 or n != enc.MAX_MODEL_BYTES + 1:
                        raise AssertionError('unbounded or repeated read')
                    return raw
            def open_once(p, *args, **kwargs):
                if p == path: return Once()
                return original_open(p, *args, **kwargs)
            with patch.object(Path, 'open', open_once):
                loaded, _ = enc.load_model(path, expected_sha256=sha)
            self.assertEqual(seen, [enc.MAX_MODEL_BYTES + 1])
            for key in weights:
                np.testing.assert_array_equal(loaded[key], weights[key])

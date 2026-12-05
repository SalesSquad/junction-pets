"""Exact feature regression for the experimental shared-evidence encoder."""
import unittest
from unittest.mock import patch
import numpy as np
import typed_encoder as enc


class LexicalReuseTests(unittest.TestCase):
    def test_exact_unicode_digits_negation_and_substring(self):
        source = 'ÄITI ei ١٢; 42, abc_def! ²'
        self.assertEqual(enc.lexical(source, 'äiti ei ١٢'),
                         [1, 3/7, 3/7, 1, 1, 0, 1, 1, 0, 3/7, 1, .07])

    def test_one_source_preparation_per_group_and_prepared_scoring(self):
        rows = [{'source': 'Äiti ei 42. A owns service B.', 'question': 'Who owns?',
                 'options': ['A', 'B', 'ei', '42'], 'gold': [0]},
                {'source': 'No, not B. C owns service D.', 'question': 'Who owns?',
                 'options': ['C', 'D'], 'gold': [0]}]
        expected = np.asarray([enc.lexical(r['source'], r['question']+'\n'+o)
                               for r in rows for o in r['options']], np.float32)
        with patch.object(enc, '_lexical_source', wraps=enc._lexical_source) as prepare:
            packed = enc.pack(rows)
            self.assertEqual(prepare.call_count, len(rows))
        np.testing.assert_array_equal(packed['lex'], expected)
        p = enc.init(42)
        row = rows[0]
        prepared = enc.prepare_source(p, row['source'])
        with patch.object(enc, '_lexical_source', wraps=enc._lexical_source) as prepare:
            scores = enc.score_prepared(p, prepared, row['source'], row['question'], row['options'])
            self.assertEqual(prepare.call_count, 1)
        self.assertTrue(np.isfinite(scores).all())
        np.testing.assert_allclose(scores, enc.forward(p, enc.pack([row])), rtol=1e-5, atol=1e-7)


if __name__ == '__main__':
    unittest.main()

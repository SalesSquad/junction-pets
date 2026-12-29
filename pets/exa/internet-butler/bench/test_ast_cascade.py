#!/usr/bin/env python3
"""Focused checks for the research-only AST/cascade diagnostic."""
import unittest
import numpy as np
from train_ast_cascade import ast_features, design, fit_binary, predict
class TestAstCascade(unittest.TestCase):
    def row(self):
        return {"context":"    def test_x(self):\n        self.assertEqual(value, 1)\n        with self.assertRaises(ValueError):\n            run()","delta":"- return True\n+ return False","reached":True,"covered_lines":10,"case":"flip-bool-7","class":0,"repo":"a","test":"test_x"}
    def test_no_outcome_or_identity_features(self):
        a=self.row();b=dict(a,repo="unseen",test="another",**{"class":2})
        for mode in ("base","ast"):
            np.testing.assert_array_equal(design([a],mode),design([b],mode))
    def test_ast_assertion_signal(self):
        a=self.row(); b=dict(a,context="def test_x(self):\n    run()")
        self.assertNotEqual(ast_features(a),ast_features(b))
        self.assertEqual(design([a], "base").shape,(1,14))
        self.assertGreater(design([a], "ast").shape[1],14)
    def test_cascade_separates_error_and_detection(self):
        x=np.array([[-3.],[-2.],[-1.],[1.],[2.],[3.]])
        e=fit_binary(x,np.array([0,0,0,1,1,1]),1,False)
        k=fit_binary(x[:4],np.array([1,1,0,0]),1,False)
        p=predict("cascade",(e,k),x)
        np.testing.assert_allclose(p.sum(1),1)
        np.testing.assert_allclose(p[:,2],e.predict_proba(x)[:,1])
        np.testing.assert_allclose(p[:,0]+p[:,1],1-p[:,2])
    def test_binary_missing_class_refused(self):
        with self.assertRaises(ValueError):
            fit_binary(np.zeros((3,1)),np.ones(3,dtype=int),1,False)
    def test_malformed_context_refused(self):
        with self.assertRaises(SyntaxError):
            ast_features(dict(self.row(),context="def bad("))
    def test_nonfinite_prediction_refused(self):
        class Bad:
            def predict_proba(self,x): return np.full((len(x),3),float("nan"))
        with self.assertRaises(ValueError):
            predict("flat",Bad(),np.ones((2,1)))
if __name__=="__main__":unittest.main()

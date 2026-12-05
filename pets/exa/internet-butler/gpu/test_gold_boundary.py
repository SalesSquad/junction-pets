"""Gold validation at every experimental evaluation boundary."""
import unittest
import numpy as np
import typed_encoder as enc


class GoldBoundary(unittest.TestCase):
    def test_invalid_gold_at_direct_boundaries(self):
        z=np.array([0.,1.,2.])
        for gold in ([],[-1],[3],[0,0],[1.5],[True],["1"],None,1,"1",[[0]]):
            with self.subTest(gold=gold):
                b={"rows":[{"gold":gold}],"offsets":[0,3]}
                with self.assertRaises(ValueError): enc.loss_gradient(z,b)
                with self.assertRaises(ValueError): enc.metrics(z,b)
                with self.assertRaises(ValueError):
                    enc.pack([{"source":"evidence","question":"which?","options":["a","b","c"],"gold":gold}])

    def test_valid_multigold_list_and_tuple_are_equivalent(self):
        z=np.array([2.,-1.,0.5])
        a={"rows":[{"gold":[1,2]}],"offsets":[0,3]}
        b={"rows":[{"gold":(1,2)}],"offsets":[0,3]}
        la,ga=enc.loss_gradient(z,a);lb,gb=enc.loss_gradient(z,b)
        self.assertEqual(la,lb)
        np.testing.assert_array_equal(ga,gb)
        self.assertEqual(enc.metrics(z,a),enc.metrics(z,b))

    def test_missing_gold_rejected(self):
        z=np.zeros(3);b={"rows":[{}],"offsets":[0,3]}
        with self.assertRaises(ValueError): enc.loss_gradient(z,b)
        with self.assertRaises(ValueError): enc.metrics(z,b)


if __name__=="__main__": unittest.main()

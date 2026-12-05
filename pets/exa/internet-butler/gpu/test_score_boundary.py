"""Reject malformed experimental score batches before reporting metrics."""
import unittest
import numpy as np
import typed_encoder as enc


class ScoreBoundary(unittest.TestCase):
    def test_bad_scores_and_offsets(self):
        rows=[{"gold":[0]},{"gold":[1]}]
        for z,offsets in [([1.,2.,3.,4.,5.],[0,2,4]),([1.,2.,3.],[0,2,4]),
                          ([1.,2.,3.,4.],[1,2,4]),([1.,2.,3.,4.],[0,3,2]),
                          ([1.,2.,3.,4.],[0,0,4]),([1.,2.,3.,4.],[0.,2.,4.]),
                          ([1.,2.,3.,4.],[0,2]),([[1.,2.],[3.,4.]],[0,2,4]),
                          ([1.,float('nan'),3.,4.],[0,2,4]),([1.,2.,float('inf'),4.],[0,2,4]),
                          ([1+1j,2,3,4],[0,2,4]),([True,False,True,False],[0,2,4])]:
            b={"rows":rows,"offsets":offsets}
            with self.subTest(z=z,offsets=offsets):
                for f in (enc.loss_gradient,enc.metrics):
                    with self.assertRaises(ValueError): f(np.asarray(z),b)
        for f in (enc.loss_gradient,enc.metrics):
            with self.assertRaises(ValueError): f(np.array([]),{"rows":[],"offsets":[0]})

    def test_unrepresentable_losses_rejected(self):
        for f in (enc.loss_gradient,enc.metrics):
            with self.assertRaises(ValueError):
                f(np.array([1e308,-1e308]),{"rows":[{"gold":[1]}],"offsets":[0,2]})
            with self.assertRaises(ValueError):
                f(np.array([1e308,0.,1e308,0.]),{"rows":[{"gold":[1]},{"gold":[1]}],"offsets":[0,2,4]})

    def test_integer_gradient_is_not_truncated(self):
        b={"rows":[{"gold":[0]}],"offsets":[0,2]}
        a,g=enc.loss_gradient(np.array([0,1]),b)
        x,y=enc.loss_gradient(np.array([0.,1.]),b)
        self.assertEqual(a,x); np.testing.assert_array_equal(g,y)
        self.assertLess(g[0],0)

    def test_temperature_and_abstention(self):
        b={"rows":[{"gold":[0]}],"offsets":[0,2]}; z=np.array([1.,0.])
        for t in (0,-1,float('nan'),float('inf'),True,'1'):
            with self.subTest(T=t),self.assertRaises(ValueError): enc.metrics(z,b,T=t)
        for threshold in (-1,float('nan'),float('inf'),True,'0'):
            with self.subTest(threshold=threshold),self.assertRaises(ValueError): enc.metrics(z,b,threshold=threshold)
        self.assertEqual(enc.metrics(z,b,threshold=1.01)['answered'],0)
        m=enc.metrics(np.array([1e308,1e308]),b,T=.1)
        self.assertEqual(m['accuracy'],.5);self.assertAlmostEqual(m['nll'],np.log(2))

if __name__=='__main__': unittest.main()

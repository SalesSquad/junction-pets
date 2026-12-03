import importlib.util, json, math, pathlib, subprocess, sys, unittest
HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location("candidate",HERE/"candidate.py"); c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)

class Contract(unittest.TestCase):
    def test_frozen_original_finger_kinematics(self):
        # Frozen by evaluating glove.human_finger at the required source SHA.
        got=c.finger_points("index",[0,0,0])
        self.assertEqual(got,[[.03,0,.095],[.03,0,.14],[.03,0,.166],[.03,0,.188]])
        tip=c.finger_points("index",[math.pi/2,0,0])[-1]
        self.assertAlmostEqual(tip[1],-.093); self.assertAlmostEqual(tip[2],.095)
    def test_closure_lead_and_clamp(self):
        p=c.closure_pose("power",.5)
        self.assertAlmostEqual(p["middle"][0],math.radians(85)*.515)
        self.assertEqual(c.closure_pose("power",-1)["index"],[0,0,0])
    def test_tactile_grip_excludes_thumb_and_palm(self):
        self.assertEqual(c.tactile_grip(dict(index=1,middle=2,ring=3,little=4,thumb=99,palm=99)),10)
    def test_negative_inputs_fail_closed(self):
        with self.assertRaises(ValueError): c.finger_points("thumb",[0,0,0])
        with self.assertRaises(ValueError): c.closure_pose("unknown",.5)
        with self.assertRaises(ValueError): c.tactile_grip(dict(index=1,middle=2,ring=3,little=-1))

if __name__=="__main__": unittest.main()

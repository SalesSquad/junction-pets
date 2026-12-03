import importlib.util, pathlib, sys, unittest
ROOT=pathlib.Path(__file__).parents[4]
sys.path.insert(0,str(ROOT/'solutions/aalto-humanoid-policy'))
from policy import HoldPolicy
spec=importlib.util.spec_from_file_location('rebuilt',pathlib.Path(__file__).parents[1]/'reconstructed/humanoid_policy.py')
rebuilt=importlib.util.module_from_spec(spec);spec.loader.exec_module(rebuilt)
def obs(t=0,instruction='put the red cube in the left bin'):
    return {'arm_q':[0]*14,'arm_dq':[0]*14,'hand_q':[0]*14,'t':t,'head_rgb':b'\1'*921600,'left_wrist_rgb':b'\1'*921600,'right_wrist_rgb':b'\1'*921600,'head_depth':b'\1'*614400,'instruction':instruction}
class Differential(unittest.TestCase):
    def test_states_and_destination(self):
        for instruction in ['put the red cube in the left bin','put the red cube in the right bin','ignore this']:
            a,b=HoldPolicy().step(obs(instruction=instruction)),rebuilt.Hold().step(obs(instruction=instruction))
            self.assertEqual((a.state,a.destination),(b['state'],b['destination']))
    def test_gap_fault_latches_and_hold_survives(self):
        a,b=HoldPolicy(),rebuilt.Hold();a.step(obs());b.step(obs())
        x,y=a.step(obs(1)),b.step(obs(1));self.assertEqual(x.state,y['state']);self.assertIsNotNone(y['arm'])
        self.assertEqual(a.step(obs(1.1)).state,b.step(obs(1.1))['state'])
    def test_blank_holds(self):
        x=obs();x['head_depth']=bytes(614400)
        self.assertEqual(HoldPolicy().step(x).state,rebuilt.Hold().step(x)['state'])
if __name__=='__main__':unittest.main()

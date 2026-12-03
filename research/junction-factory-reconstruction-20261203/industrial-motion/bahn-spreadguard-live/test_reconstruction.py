import unittest
from reconstruction import road_index, round_up_div, open_at, remaining_fee_budget

class FrozenOriginalContract(unittest.TestCase):
    def test_map_and_integer_rounding(self):
        self.assertEqual(road_index({"roads":[{"from":"A","to":"B","minutes":3},{"from":"B","to":"C","minutes":-1}]}),{("A","B"):3})
        self.assertEqual(round_up_div(451,100),5)
    def test_weekend_and_trade_in(self):
        dealer={"privateAddress":False,"hours":{"opens":540,"closes":1020,"weekdays":[0,1,2,3,4],"saturday":None}}
        self.assertEqual(open_at(dealer,5*1440+720,7*1440+640,{"from":0,"to":11000}),7*1440+540)
        private={"privateAddress":True,"hours":None}
        self.assertIsNone(open_at(private,1100,1300,{"from":990,"to":1050}))
        self.assertEqual(open_at(private,1100,1300,{"from":990,"to":1050},True),1100)
    def test_budget_boundaries_and_negative(self):
        self.assertEqual(remaining_fee_budget(48000,False,0,0,1,1),40800)
        self.assertEqual(remaining_fee_budget(48000,True,0,0,1,1),48960)
        self.assertEqual(remaining_fee_budget(70000,False,12000,4000,1,1),43500)
        self.assertEqual(remaining_fee_budget(None,False,0,0,1,1),1)
        self.assertEqual(remaining_fee_budget(100,False,1000,0,1,2),1)

if __name__ == '__main__': unittest.main()

"""Independent contract reconstruction: validate observations and emit hold only."""
import math, re
DEST={'red':'left','yellow':'center','blue':'right'}
def destination(text):
    if not isinstance(text,str): return None
    m=re.fullmatch(r'(?:please )?(?:put|place|move|sort) (?:the )?(red|yellow|blue) (?:object|item|block|cube) (?:in|into|to) (?:the )?(?:(left|center|right) )?bin(?: please)?',text.lower().strip().rstrip('.!'))
    if not m:return None
    expected=DEST[m.group(1)];return expected if m.group(2) in (None,expected) else None
class Hold:
    def __init__(self):self.reset()
    def reset(self):self.arm=self.hand=self.time=None;self.fault=False
    def step(self,o):
        try:
            if self.fault:raise ValueError('latched fault; reset required')
            if not isinstance(o,dict):raise ValueError('observation must be a mapping')
            def vec(key):
                v=o.get(key)
                if not isinstance(v,(list,tuple)) or len(v)!=14 or any(isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x) for x in v):raise ValueError(key+': expected 14 finite numbers')
                return tuple(float(x) for x in v)
            arm,hand=vec('arm_q'),vec('hand_q');vec('arm_dq');t=o.get('t')
            if isinstance(t,bool) or not isinstance(t,(int,float)) or not math.isfinite(t) or t<0:raise ValueError('invalid time')
            gap=0 if self.time is None else t-self.time
            if self.time is not None and gap<=0:raise ValueError('stale/nonmonotonic observation')
            if gap>=1:raise ValueError('safe-stop gap >=1s')
            for key,size in [('head_rgb',921600),('left_wrist_rgb',921600),('right_wrist_rgb',921600),('head_depth',614400)]:
                if not isinstance(o.get(key),bytes) or len(o[key])!=size:raise ValueError(key+': invalid frame')
            state='READY' if destination(o.get('instruction')) else 'ABSTAIN'
            if gap>=.2 or not all(any(o[k]) for k in ('head_rgb','left_wrist_rgb','right_wrist_rgb','head_depth')):state='HOLD'
            if self.arm is None:self.arm,self.hand=arm,hand
            self.time=float(t);return {'state':state,'arm':self.arm,'hand':self.hand,'destination':destination(o.get('instruction'))}
        except ValueError as e:self.fault=True;return {'state':'FAULT','reason':str(e),'arm':self.arm,'hand':self.hand,'destination':None}

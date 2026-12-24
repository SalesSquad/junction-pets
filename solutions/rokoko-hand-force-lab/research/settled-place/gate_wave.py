"""A/B/C on fixed tabletop scene variants. Simulation and diagnostics only."""
import ctypes as C
from concurrent.futures import ProcessPoolExecutor
from collections import deque
import hashlib, json, math, sys
from pathlib import Path
import mujoco
import numpy as np
from hand import load, act, max_effort, forces
from glove import Glove, apply
from tasks import initarm, setarm
from grip_control import DampedForceGrip

# New diagnostic seeds; not externally sequestered. Box family was not in the first wave.
CASES=[(929,.29,.97,.021,"cylinder",.002),(967,.35,.85,.023,"cylinder",-.004),
       (983,.23,1.08,.019,"cylinder",.003),(1009,.32,.94,.018,"box",.002),
       (1031,.34,.83,.019,"box",-.003),(1063,.27,1.07,.020,"box",.005),
       (1091,.30,.96,.019,"box",0.),(1123,.31,1.02,.022,"cylinder",.005)]
POLICIES=["fixed-reference","settled-place"]
LIB=C.CDLL(str(Path(__file__).with_name("liblift_guard.so")))
LIB.stable_sample.argtypes=[C.c_double,C.c_double,C.c_uint,C.c_double]
LIB.stable_sample.restype=C.c_uint
LIB.lift_state.argtypes=[C.c_uint,C.c_double]
LIB.lift_state.restype=C.c_uint

def rollout(task):
    seed,mass,mu,radius,shape,dy,policy,fault=task
    assert shape in ("cylinder","box") and policy in POLICIES
    size=f"{radius} 0.07" if shape=="cylinder" else f"{radius} {radius} 0.07"
    world=f'<body name="obj" pos="0.338 {0.09+radius+dy} 0.0"><freejoint/><geom name="obj" type="{shape}" size="{size}" mass="{mass}" friction="{mu} 0.01 0.003" condim="4"/></body>'
    m,d=load(world,arm=True,floor=-0.0705)
    A=act(m); ob=m.body('obj').id; max_effort(m,6)
    initarm(m,d,roll=-1.5708); mujoco.mj_forward(m,d)
    glove=Glove("power",seed=seed); damp=DampedForceGrip(); closed=0.0; filt=0.0
    queue=deque(maxlen=3); rng=np.random.default_rng(seed+734)
    previous=None; latest=None; stable=0; lift=None; timed_out=False; last_sample=None
    dt=float(m.opt.timestep); phase=0.; traces=[]; peak=0.; above=0; bad=0; slip_samples=0
    gated=policy=="damped-gated"
    sample_stride=20  # 50 Hz with 40 ms explicit delay
    wp=lambda t,ts,v: float(np.interp(t,ts,v))
    placement=policy=="settled-place"; settled=0; released_at=None; faults=0
    for step in range(round(16.0/dt)):
        t=d.time; pos=d.body("obj").xpos; palm=d.body("rh_palm")
        f=forces(m,d,ob); norm=sum(f[n] for n in ("index","middle","ring","little"))
        filt+=.02*(norm-filt); peak=max(peak,norm); above+=norm>60.
        if step%sample_stride==0 and not (fault and 4.25<t<5.55):
            rel=palm.xmat.reshape(3,3).T@(pos-palm.xpos)
            contacts=sum(f[n]>1. for n in ("index","middle","ring","little"))
            queue.append((t,rel+rng.normal(0,.00022,3),max(0,filt+rng.normal(0,.30)),contacts))
            if len(queue)==3:
                latest=queue[0]
                stamp,pose_pose,force,n=latest
                speed=math.inf if previous is None else float(np.linalg.norm(pose_pose-previous[1])/(stamp-previous[0]))
                previous=latest; last_sample=(stamp,force,n,speed)
                good=LIB.stable_sample(t-stamp,force,n,speed)
                stable=min(1000,stable+1) if good else 0
                bad+=not good; slip_samples+=math.isfinite(speed) and speed>.065
        if not gated:
            phase=min(14.5,t)
            if lift is None and phase>=4.6: lift=t
        elif t<4.6:
            phase=t
        elif lift is None:
            phase=4.6
            if last_sample is None or t-last_sample[0]>.07: stable=0
            decision=LIB.lift_state(stable,t-4.6)
            if decision==1 and not timed_out: lift=t
            if decision==2: timed_out=True
        else: phase=min(14.5,4.6+t-lift)
        y=wp(phase,[0,.5,2.,12.2,13.6],[0,0,.07,.07,0.])
        z=wp(phase,[4.6,6.,9.85,11.50,12.15],[0,.12,.12,.018,.003]) if placement else wp(phase,[4.6,6.,10.,11.2],[0,.12,.12,.003])
        x=wp(phase,[6.,7.],[0,.12])
        roll=-1.5708+wp(phase,[7.2,8.2,8.8,9.8],[0,-1.,-1.,0])
        if placement and released_at is None and phase>=12.15: y=.07
        setarm(m,d,A,x=x,y=y,z=z,roll=roll)
        tgt=30. if 2.2<phase<11.5 and not timed_out else 0.
        # Observe object support via simulated contact; never use evaluator success as control input.
        if placement:
            supported=False
            if phase>=11.5 and not fault:
                for idx in range(d.ncon):
                    c=d.contact[idx]
                    a,b=int(c.geom1),int(c.geom2)
                    if {a,b}=={m.geom("floor").id,m.geom("obj").id}:
                        supported=True
                        break
            settled=settled+1 if supported and phase>=12.0 else 0
            if settled>=round(.12/dt) and released_at is None: released_at=t
            tgt=30. if 2.2<phase and released_at is None else 0.
        if policy in ("fixed-reference","settled-place"): closed=float(np.clip(closed+(.0004*np.tanh((tgt-filt)/10.) if tgt>0 else -.0015),0,1))
        else: closed=damp(closed,tgt,filt,dt)
        control,_=glove(t,closed); apply(m,d,A,control)
        mujoco.mj_step(m,d)
        if step%sample_stride==0:
            current=d.body("obj")
            traces.append([t,phase,float(current.xpos[2]),filt,float(norm),z])
    current=d.body("obj"); tilt=float(np.degrees(np.arccos(np.clip(current.xmat.reshape(3,3)[2,2],-1,1))))
    moved=float(current.xpos[0]-.338); final_height=float(current.xpos[2])
    held=[row for row in traces if 6.25<=row[1]<10.0]
    carry=float(np.mean([row[2] for row in held])) if held else 0.
    passed=bool(not timed_out and (not placement or released_at is not None) and carry>.05 and moved>=.065 and tilt<15 and abs(final_height+.0005)<.012)
    return dict(seed=seed,shape=shape,mass=mass,friction=mu,radius=radius,y_offset=dy,policy=policy,fault=fault,
        qualified=False, success=passed, abstained=timed_out,lift_at=lift,peak_force_n=peak,
        exposure_over_60n_s=above*dt, bad_samples=bad,slip_proxy_samples=slip_samples,
        carry_mean_mm=carry*1000.,final_z_mm=final_height*1000.,moved_x_mm=moved*1000.,tilt_deg=tilt,
        max_lift_command_m=max(q[5] for q in traces),release_confirmed_at=released_at)
def run(out):
    path=Path(out)
    if path.exists(): raise ValueError("refuse overwrite")
    tasks=[(*case,policy,False) for case in CASES for policy in POLICIES]
    tasks.append((*CASES[0],"settled-place",True))
    with ProcessPoolExecutor(max_workers=4) as pool:
        rows=list(pool.map(rollout,tasks))
    adverse=rows[-1]
    if adverse["success"] or adverse["release_confirmed_at"] is not None:
        raise RuntimeError("missing support signal must refuse release")
    files={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (Path(__file__),Path("lift_guard.rs"),Path("liblift_guard.so"))}
    with path.open("x") as f: json.dump({"schema":"motionbridge.settled-place-research/v1","engine":mujoco.__version__,
        "source_sha256":files,"candidate_is_rl":False,"physical_robot":False,"rows":rows},f,indent=2);f.write("\n")
if __name__=="__main__": run(sys.argv[1])

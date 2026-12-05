"""Independent executable reconstruction of the Green Edge decision kernel."""
POLICY = {"maxAgeMs": 30000, "debounce": 2, "maxGapMs": 15000}

def initial_state():
    return {"fan":False,"light":False,"pending":"","count":0,"lastAt":None,"lastDigest":None}

def evaluate(sample, state=None, *, now=None, opt_in=False, override="auto"):
    state = initial_state() if state is None else state
    now = sample.get("at") if now is None and isinstance(sample,dict) else now
    def hold(reason):
        clean=initial_state(); clean.update(lastAt=state.get("lastAt"),lastDigest=state.get("lastDigest"))
        return {"decision":"HOLD","reason":reason,"action":None,"state":clean}
    if type(now) is not int or now < 0: return hold("Invalid evaluation clock")
    if not isinstance(sample,dict) or type(sample.get("at")) is not int or not 0 <= sample["at"] <= now or now-sample["at"]>30000:
        return hold("Missing, future or stale measurement")
    limits={"temperature":(-20,60),"humidity":(0,100),"occupancy":(0,100),"lux":(0,200000)}
    for key,(lo,hi) in limits.items():
        v=sample.get(key)
        if isinstance(v,bool) or not isinstance(v,(int,float)) or not lo<=v<=hi or key=="occupancy" and type(v) is not int:
            return hold(f"Malformed or missing {key}")
    if sample.get("connected") is not True:return hold("Sensor disconnected")
    if override not in ("auto","off") or type(opt_in) is not bool:return hold("Invalid control input")
    if state.get("lastAt") is not None and sample["at"]<=state["lastAt"]:return hold("Duplicate or out-of-order sample")
    gap=state.get("lastAt") is not None and sample["at"]-state["lastAt"]>15000
    prior=initial_state() if gap else state
    fan=sample["occupancy"]>0 and (sample["temperature"]>(25 if prior["fan"] else 26) or sample["humidity"]>(65 if prior["fan"] else 69))
    light=sample["occupancy"]>0 and sample["lux"]<(400 if prior["light"] else 250)
    target=f"{str(fan).lower()}:{str(light).lower()}"; count=prior["count"]+1 if prior["pending"]==target else 1
    nxt={**prior,"pending":target,"count":min(count,2),"lastAt":sample["at"]}
    if override=="off":
        nxt.update(fan=False,light=False,count=0,pending="")
        return {"decision":"OVERRIDE","action":{"fan":False,"light":False} if opt_in else None,"state":nxt}
    if count<2:return {"decision":"HOLD","action":None,"state":nxt}
    if not opt_in:
        nxt.update(fan=False,light=False,pending="",count=0)
        return {"decision":"PROPOSE","action":None,"proposed":{"fan":fan,"light":light},"state":nxt}
    nxt.update(fan=fan,light=light)
    return {"decision":"SIMULATE","action":{"fan":fan,"light":light},"state":nxt}

def account(ledger, start, end, baseline_watts, scenario_watts):
    vals=(start,end)
    if any(type(x) is not int for x in vals) or start<0 or not start<end<=start+60000: raise ValueError("Invalid energy interval or watt assumption")
    if any(isinstance(x,bool) or not isinstance(x,(int,float)) or not 0<=x<=10000 for x in (baseline_watts,scenario_watts)): raise ValueError("Invalid energy interval or watt assumption")
    if any(start<b and end>a for a,b in ledger.get("intervals",[])):raise ValueError("Overlapping interval: double-counting refused")
    hours=(end-start)/3600000
    base=ledger.get("estimatedBaselineKWh",0)+baseline_watts*hours/1000
    scen=ledger.get("estimatedScenarioKWh",0)+scenario_watts*hours/1000
    return {**ledger,"intervals":ledger.get("intervals",[])+[[start,end]],"estimatedBaselineKWh":base,"estimatedScenarioKWh":scen,"estimatedAvoidedKWh":base-scen}

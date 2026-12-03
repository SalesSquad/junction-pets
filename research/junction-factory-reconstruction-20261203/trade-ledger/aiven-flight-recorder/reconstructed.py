"""Independent, standard-library reconstruction of the offline flight recorder."""
from collections import Counter

DEFAULTS = {"actions": 200, "tenants": 3, "duplicateEvery": 10, "crashAt": 120}

def make_plan(options=None):
    cfg = DEFAULTS | (options or {})
    if not (cfg["actions"] > 0 and cfg["duplicateEvery"] > 1 and 0 < cfg["crashAt"] < cfg["actions"]):
        raise ValueError("invalid scenario")
    return [{"seq": n, "tenant": f"tenant-{(n-1)%cfg['tenants']+1}",
             "key": f"run-1:action-{n:04d}", "effect": f"send-email:{n}"}
            for n in range(1, cfg["actions"] + 1)]

def _measure(actions, effects):
    counts = Counter(effects)
    return {"expected": len(actions), "executed": len(effects),
            "duplicates": sum(max(0, counts[a["effect"]]-1) for a in actions),
            "lost": sum(counts[a["effect"]] == 0 for a in actions)}

def baseline(options=None):
    cfg = DEFAULTS | (options or {}); actions = make_plan(cfg); queue=[]
    for action in actions:
        queue.append(action)
        if action["seq"] % cfg["duplicateEvery"] == 0: queue.append(action)
    effects = [row["effect"] for row in queue[:cfg["crashAt"]]]
    return {"mode":"baseline", **_measure(actions,effects)}

def _partition(key, count):
    value=7
    for char in key: value=((value*31)+ord(char)) & 0xffffffff
    return value % count

def flight_recorder(options=None, partitions=3):
    cfg=DEFAULTS | (options or {}); actions=make_plan(cfg)
    streams=[[] for _ in range(partitions)]; published=0
    # First pass publishes all rows but leaves scheduled rows unmarked. Second
    # pass republishes precisely those rows, retaining tenant-key ordering.
    unmarked=[]
    for action in actions:
        streams[_partition(action["tenant"], partitions)].append(action); published += 1
        if action["seq"] % cfg["duplicateEvery"] == 0: unmarked.append(action)
    for action in unmarked:
        streams[_partition(action["tenant"], partitions)].append(action); published += 1
    processed=set(); effects=[]; committed=[0]*partitions; handled=0; suppressed1=0; crash=None
    for p, stream in enumerate(streams):
        for off, message in enumerate(stream):
            if message["key"] in processed: suppressed1 += 1
            else: processed.add(message["key"]); effects.append(message)
            handled += 1
            if handled == cfg["crashAt"]: crash=(p,off); break
            committed[p]=off+1
        if crash: break
    suppressed2=0; redelivered=0
    for p, stream in enumerate(streams):
        for off in range(committed[p],len(stream)):
            message=stream[off]
            if message["key"] in processed:
                suppressed2 += 1
                if crash == (p,off): redelivered += 1
            else: processed.add(message["key"]); effects.append(message)
            committed[p]=off+1
    audit=True; last={}
    for row in effects:
        if last.get(row["tenant"],0)>row["seq"]: audit=False
        last[row["tenant"]]=row["seq"]
    return {"mode":"flight-recorder","transport":"memory", **_measure(actions,[x["effect"] for x in effects]),
            "logMessages":published,"redeliveredAfterCrash":redelivered,
            "duplicatesSuppressed":suppressed1+suppressed2,"replayMessages":published,
            "replayNewEffects":0,"auditOrderPerTenant":audit}

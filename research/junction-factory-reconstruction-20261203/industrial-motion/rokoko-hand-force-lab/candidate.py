"""Independent, dependency-free reconstruction of the observable hand/glove contract."""
from __future__ import annotations
import math

FINGER_BASES = {"index": (.030, 0, .095), "middle": (.008, 0, .099),
                "ring": (-.013, 0, .093), "little": (-.032, 0, .082)}
FINGER_LENGTHS = {"index": (.045, .026, .022), "middle": (.050, .030, .023),
                  "ring": (.046, .028, .023), "little": (.036, .020, .020)}

def finger_points(name: str, joint_radians: list[float]) -> list[list[float]]:
    if name not in FINGER_BASES or len(joint_radians) != 3 or not all(math.isfinite(x) for x in joint_radians):
        raise ValueError("invalid finger or joint vector")
    p = list(FINGER_BASES[name]); out = [p.copy()]; angle = 0.0
    for length, joint in zip(FINGER_LENGTHS[name], joint_radians):
        angle += joint
        p = [p[0], p[1] - length * math.sin(angle), p[2] + length * math.cos(angle)]
        out.append(p.copy())
    return out

def closure_pose(kind: str, closure: float) -> dict[str, list[float]]:
    if kind not in ("power", "pinch") or not math.isfinite(closure):
        raise ValueError("unsupported grasp")
    closure = min(1.0, max(0.0, closure))
    power = (85, 100, 60)
    pinch = {"index": (52,58,32), "middle": (8,10,5), "ring": (8,10,5), "little": (8,10,5)}
    result = {}
    for i, name in enumerate(FINGER_BASES):
        target = power if kind == "power" else pinch[name]
        digit_closure = min(1.0, closure * (1 + (.03 * i)))
        result[name] = [math.radians(v) * digit_closure for v in target]
    return result

def tactile_grip(readings: dict[str, float]) -> float:
    required = ("index", "middle", "ring", "little")
    if any(k not in readings or not isinstance(readings[k], (int,float)) or not math.isfinite(readings[k]) or readings[k] < 0 for k in required):
        raise ValueError("invalid tactile reading")
    return sum(readings[k] for k in required)

"""Isolated simulation challenger, not a deployment controller."""
import math


class DampedForceGrip:
    """Rate-limited integral action with a bounded force-trend term.

    Only consumes exactly the measurements and target available to the
    incumbent. Hidden cylinder geometry and physics parameters are not inputs.
    """
    def __init__(self):
        self.last = None
        self.trend = 0.0

    def __call__(self, closure, target, measured, dt):
        if not all(map(math.isfinite, (closure, target, measured, dt))) or not 0 < dt <= .02:
            raise ValueError("invalid force sample")
        if self.last is None:
            self.last = measured
        deriv = max(-500., min(500., (measured - self.last) / dt))
        self.last = measured
        self.trend += min(1., dt / .055) * (deriv - self.trend)
        if target <= 0.:
            self.trend = 0.
            return max(0., closure - 1.5 * dt)
        predictive_force = measured + max(-8., min(12., .065 * self.trend))
        error = target - predictive_force
        if abs(error) <= 1.0:
            return closure
        rate = .36 * math.tanh((error - math.copysign(1., error)) / 9.)
        return min(1., max(0., closure + rate * dt))

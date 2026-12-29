"""Servo model: second-order response with a speed limit and a dead time."""

from dataclasses import dataclass

import numpy as np

DT = 0.001  # integration step in seconds


@dataclass
class ServoParams:
    wn: float = 25.0          # natural frequency, rad/s
    zeta: float = 0.9         # damping ratio
    max_speed: float = 400.0  # deg/s
    delay: float = 0.02       # s


def simulate(params, t, command, start_angle=None):
    """Return the predicted angle at the times t for the commanded angles."""
    t = np.asarray(t, dtype=float)
    command = np.asarray(command, dtype=float)
    grid = np.arange(t[0], t[-1] + DT, DT)

    # A command holds until the next one, and acts after the dead time.
    index = np.searchsorted(t, grid - params.delay + 1e-9, side="right") - 1
    target = command[np.clip(index, 0, len(t) - 1)]

    angle = float(command[0] if start_angle is None else start_angle)
    speed = 0.0
    angles = np.empty(len(grid))
    for i, goal in enumerate(target.tolist()):
        angles[i] = angle
        accel = params.wn**2 * (goal - angle) - 2 * params.zeta * params.wn * speed
        speed += accel * DT
        speed = max(-params.max_speed, min(params.max_speed, speed))
        angle += speed * DT
    return np.interp(t, grid, angles)

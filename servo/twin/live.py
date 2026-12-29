"""Digital twin running next to a SIMULATED servo.

    python twin/live.py

1. Identify the servo's parameters from a recording (as in fit.py).
2. Run the twin beside the servo: a Kalman filter estimates angle and speed.
3. Block the servo. The twin notices the mismatch and commands a safe position.
"""

from collections import deque

import matplotlib.pyplot as plt
import numpy as np

from fit import fit, synthetic_recording
from servo_model import DT, ServoParams

SAMPLE_S = 0.01
SUBSTEPS = round(SAMPLE_S / DT)

NOISE_DEG = 0.5          # sensor noise (standard deviation)
FAULT_LIMIT_DEG = 8.0    # allowed gap between twin and servo
FAULT_SAMPLES = 5        # gap must last this many samples (50 ms)

COMMANDS = [90, 120, 60, 150, 60, 150, 150]  # one per second
BLOCK_FROM_S = 5.0       # an obstacle appears during the last large move
BLOCK_ANGLE = 100.0


def step(params, angle, speed, goal):
    """Advance the servo model by DT. Also say if the speed limit is active."""
    accel = params.wn**2 * (goal - angle) - 2 * params.zeta * params.wn * speed
    speed += accel * DT
    limited = abs(speed) > params.max_speed
    speed = max(-params.max_speed, min(params.max_speed, speed))
    return angle + speed * DT, speed, limited


class DelayLine:
    """Returns each command after the servo's dead time."""

    def __init__(self, delay, start):
        length = max(0, round(delay / DT))
        self.queue = deque([start] * length)

    def push(self, command):
        self.queue.append(command)
        return self.queue.popleft()


class SimulatedServo:
    """Stands in for the real servo and its angle sensor."""

    def __init__(self, params, angle, block, seed):
        self.params, self.angle, self.speed = params, angle, 0.0
        self.delay = DelayLine(params.delay, angle)
        self.block = block
        self.rng = np.random.default_rng(seed)

    def update(self, t, command):
        for _ in range(SUBSTEPS):
            goal = self.delay.push(command)
            self.angle, self.speed, _ = step(self.params, self.angle, self.speed, goal)
            if self.block and t >= BLOCK_FROM_S and self.angle > BLOCK_ANGLE:
                self.angle, self.speed = BLOCK_ANGLE, 0.0
        return self.angle + self.rng.normal(0, NOISE_DEG)


class Twin:
    def __init__(self, params, angle):
        self.params = params
        self.delay = DelayLine(params.delay, angle)
        # Free-running model: where a healthy servo would be.
        self.expected, self.expected_speed = angle, 0.0
        # Kalman filter: where the servo most likely is.
        self.x = np.array([angle, 0.0])
        self.P = np.diag([1.0, 100.0])
        self.Q = np.diag([0.001, 200.0])  # model uncertainty per DT
        self.count = 0
        self.fault = False

    def update(self, command, measured):
        p = self.params
        for _ in range(SUBSTEPS):
            goal = self.delay.push(command)
            self.expected, self.expected_speed, _ = step(
                p, self.expected, self.expected_speed, goal)

            angle, speed, limited = step(p, self.x[0], self.x[1], goal)
            damping = 1 - 2 * p.zeta * p.wn * DT
            if limited:  # speed no longer depends on the state
                F = np.array([[1.0, 0.0], [0.0, 0.0]])
            else:
                F = np.array([[1 - (p.wn * DT) ** 2, damping * DT],
                              [-(p.wn**2) * DT, damping]])
            self.x = np.array([angle, speed])
            self.P = F @ self.P @ F.T + self.Q

        gain = self.P[:, 0] / (self.P[0, 0] + NOISE_DEG**2)
        self.x = self.x + gain * (measured - self.x[0])
        self.P = self.P - np.outer(gain, self.P[0])

        gap = self.expected - self.x[0]
        self.count = self.count + 1 if abs(gap) > FAULT_LIMIT_DEG else 0
        if self.count >= FAULT_SAMPLES:
            self.fault = True  # stays set until restart
        return gap


def run(true_params, twin_params, block=True, seed=1):
    servo = SimulatedServo(true_params, COMMANDS[0], block, seed)
    twin = Twin(twin_params, COMMANDS[0])
    log, fault_time, safe_command = [], None, None

    for k in range(round(len(COMMANDS) / SAMPLE_S)):
        t = k * SAMPLE_S
        command = COMMANDS[k // round(1 / SAMPLE_S)]
        if safe_command is not None:
            command = safe_command
        measured = servo.update(t, command)
        gap = twin.update(command, measured)
        if twin.fault and fault_time is None:
            fault_time = t
            # Hold the measured position. The filter still expects some
            # movement here, so its estimate would keep pushing.
            safe_command = float(np.clip(round(measured), 0, 180))
        log.append([t, command, servo.angle, measured, twin.x[0], twin.expected, gap])
    return np.array(log).T, fault_time, safe_command


def main():
    true_params = ServoParams(wn=32, zeta=0.75, max_speed=330, delay=0.03)
    print("Identifying the servo...")
    twin_params = fit(*synthetic_recording(true_params))

    log, fault_time, safe_command = run(true_params, twin_params)
    t, command, true, measured, estimate, expected, gap = log

    healthy = t < BLOCK_FROM_S
    def rms(values):
        return np.sqrt(np.mean((values[healthy] - true[healthy]) ** 2))
    print(f"RMS error before the fault: sensor {rms(measured):.2f} deg, "
          f"Kalman filter {rms(estimate):.2f} deg")
    if fault_time is None:
        print("No fault detected")
    else:
        blocked = t[(t >= BLOCK_FROM_S) & (true >= BLOCK_ANGLE)][0]
        print(f"Blocked at {blocked:.2f} s, detected at {fault_time:.2f} s, "
              f"safe command {safe_command:.0f} deg")

    fig, (top, bottom) = plt.subplots(
        2, 1, figsize=(10, 7), sharex=True, height_ratios=[3, 1])
    top.step(t, command, where="post", color="0.6", linestyle="--", label="Command")
    top.plot(t, measured, ".", markersize=3, color="tab:blue", label="Simulated sensor")
    top.plot(t, estimate, color="tab:orange", label="Twin: estimated angle")
    top.plot(t, expected, color="tab:green", linewidth=1, label="Twin: expected if healthy")
    top.set_ylabel("Angle (deg)")
    top.set_title("Digital twin of a simulated servo")
    bottom.plot(t, gap, color="tab:purple")
    for limit in (-FAULT_LIMIT_DEG, FAULT_LIMIT_DEG):
        bottom.axhline(limit, color="tab:red", linestyle="--", linewidth=1)
    bottom.set_ylabel("Gap (deg)")
    bottom.set_xlabel("Time (s)")
    if fault_time is not None:
        for axis in (top, bottom):
            axis.axvline(fault_time, color="tab:red",
                         label="Fault detected" if axis is top else None)
    top.legend(loc="upper left", fontsize=9)
    fig.tight_layout()
    fig.savefig("live.png", dpi=150)
    print("Saved live.png")


if __name__ == "__main__":
    main()

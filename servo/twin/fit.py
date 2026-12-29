"""Fit the servo model to a recording, or to synthetic data if none is given.

    python twin/fit.py                 synthetic data with known parameters
    python twin/fit.py data/steps.csv  recording made with record.py
"""

import sys

import matplotlib.pyplot as plt
import numpy as np
from scipy.optimize import least_squares

from servo_model import ServoParams, simulate

# Small steps reveal wn and zeta, large steps reveal the speed limit.
STEPS = [90, 100, 90, 120, 60, 150, 30, 90]
HOLD_S = 1.0


def synthetic_recording(params, noise_deg=0.5, seed=42):
    rng = np.random.default_rng(seed)
    t = np.arange(0, len(STEPS) * HOLD_S, 0.01)
    command = np.array(STEPS)[(t / HOLD_S + 1e-9).astype(int)]
    angle = simulate(params, t, command) + rng.normal(0, noise_deg, len(t))
    adc_step = 180 / 1023  # resolution of the 10-bit ADC
    return t, command, np.round(angle / adc_step) * adc_step


def load_recording(path):
    data = np.genfromtxt(path, delimiter=",", names=True)
    return data["t_s"], data["command_deg"], data["angle_deg"]


def fit(t, command, angle):
    """Try each delay on a grid and fit the other three parameters."""
    best = None
    # The firmware logs a new command up to one sample (10 ms) after it takes
    # effect, so the delay seen in the data can be slightly negative.
    for delay in np.arange(-0.01, 0.081, 0.005):
        def residuals(x):
            return simulate(ServoParams(*x, delay), t, command, angle[0]) - angle

        result = least_squares(
            residuals,
            x0=[25, 0.9, 400],
            bounds=([5, 0.2, 50], [100, 3, 1500]),
            x_scale=[10, 0.5, 200],
            diff_step=1e-3,
        )
        if best is None or result.cost < best[0]:
            best = (result.cost, ServoParams(*result.x.tolist(), float(delay)))
    return best[1]


def main():
    truth = None
    if len(sys.argv) > 1:
        t, command, angle = load_recording(sys.argv[1])
        title = "Measured servo and fitted model"
    else:
        truth = ServoParams(wn=32, zeta=0.75, max_speed=330, delay=0.03)
        t, command, angle = synthetic_recording(truth)
        title = "Synthetic data and fitted model"

    params = fit(t, command, angle)
    predicted = simulate(params, t, command, angle[0])
    rmse = np.sqrt(np.mean((predicted - angle) ** 2))

    if truth:
        print("true:  ", truth)
    print(f"fitted: wn={params.wn:.1f} rad/s, zeta={params.zeta:.2f}, "
          f"max_speed={params.max_speed:.0f} deg/s, delay={params.delay * 1000:.0f} ms")
    print(f"RMS error: {rmse:.2f} deg")

    plt.figure(figsize=(10, 5))
    plt.step(t, command, where="post", color="0.6", linestyle="--", label="Command")
    plt.plot(t, angle, ".", markersize=3, label="Servo")
    plt.plot(t, predicted, label="Model")
    plt.xlabel("Time (s)")
    plt.ylabel("Angle (deg)")
    plt.title(f"{title}, RMS error {rmse:.2f} deg")
    plt.legend()
    plt.tight_layout()
    plt.savefig("fit.png", dpi=150)
    print("Saved fit.png")


if __name__ == "__main__":
    main()

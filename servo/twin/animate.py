"""Render the simulated run from live.py as an animation (docs/live.gif)."""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.animation import FuncAnimation, PillowWriter

from fit import fit, synthetic_recording
from live import SAMPLE_S, run
from servo_model import ServoParams

FPS = 20
OUTPUT = Path(__file__).parent.parent / "docs" / "live.gif"


def arm(angle, length=1.0):
    a = np.radians(angle)
    return [0, length * np.cos(a)], [0, length * np.sin(a)]


def main():
    true_params = ServoParams(wn=32, zeta=0.75, max_speed=330, delay=0.03)
    twin_params = fit(*synthetic_recording(true_params))
    log, fault_time, _ = run(true_params, twin_params)
    t, command, true, measured, _, expected, _ = log

    fig, (dial, plot) = plt.subplots(
        1, 2, figsize=(9, 4), width_ratios=[1, 1.5], layout="constrained")

    dial.set(xlim=(-1.25, 1.25), ylim=(-0.35, 1.45), aspect="equal")
    dial.axis("off")
    dial.add_patch(plt.Rectangle((-0.3, -0.3), 0.6, 0.45, color="tab:blue", alpha=0.35))
    for tick in range(0, 181, 30):
        x, y = arm(tick, 1.15)
        dial.text(x[1], y[1], f"{tick}°", ha="center", va="center", fontsize=8, color="0.4")
    ghost, = dial.plot([], [], color="tab:green", linewidth=12, alpha=0.35,
                       solid_capstyle="round", label="Twin: expected if healthy")
    real, = dial.plot([], [], color="tab:blue", linewidth=5,
                      solid_capstyle="round", label="Simulated servo")
    dial.plot(0, 0, "o", color="0.3", markersize=8)
    status = dial.text(0, 1.36, "", ha="center", fontsize=12, fontweight="bold")
    dial.legend(loc="lower center", bbox_to_anchor=(0.5, -0.16), fontsize=8, frameon=False)

    plot.set(xlim=(0, t[-1]), ylim=(50, 160), xlabel="Time (s)", ylabel="Angle (deg)")
    lines = [
        plot.plot([], [], color="0.6", linestyle="--", label="Command")[0],
        plot.plot([], [], color="tab:green", label="Twin: expected if healthy")[0],
        plot.plot([], [], ".", color="tab:blue", markersize=3, label="Simulated sensor")[0],
    ]
    plot.legend(loc="upper left", fontsize=8)
    marker = plot.axvline(fault_time, color="tab:red", visible=False)

    def draw(frame):
        k = min(round(frame / FPS / SAMPLE_S), len(t) - 1)
        fault = t[k] >= fault_time
        real.set_data(*arm(true[k]))
        real.set_color("tab:red" if fault else "tab:blue")
        ghost.set_data(*arm(expected[k]))
        status.set_text("Blocked: holding position" if fault else "Healthy")
        status.set_color("tab:red" if fault else "tab:green")
        marker.set_visible(bool(fault))
        for line, values in zip(lines, (command, expected, measured)):
            line.set_data(t[:k + 1], values[:k + 1])

    frames = round(t[-1] * FPS) + FPS  # hold the last frame for one second
    FuncAnimation(fig, draw, frames=frames).save(OUTPUT, PillowWriter(fps=FPS), dpi=80)
    print(f"Saved {OUTPUT}")


if __name__ == "__main__":
    main()

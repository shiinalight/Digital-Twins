"""Digital twin of a small heater, measured with a thermistor.

    python twin/heater_twin.py calibrate PORT   identify the heater (4 minutes)
    python twin/heater_twin.py run PORT         run the twin live (3 minutes)
"""

import json
import sys
import time
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import serial
from scipy.optimize import least_squares

DATA = Path(__file__).parent.parent / "data"
DOCS = Path(__file__).parent.parent / "docs"
DT = 0.1  # model step in seconds

CALIBRATION = [(30, 0), (100, 1), (110, 0)]  # (seconds, heater)
RUN = [(10, 0), (170, 1)]
MIN_LIMIT = 1.2      # smallest gap in degrees that counts as a fault
FAULT_SECONDS = 3.0  # the gap must last this long


class Model:
    """Heat flows from the resistors to the sensor and to the room."""

    def __init__(self, params, room):
        self.rise, self.tau_heater, self.tau_sensor = params
        self.room = self.heater = self.sensor = room

    def update(self, on, seconds):
        steps = max(1, round(seconds / DT))
        dt = seconds / steps
        for _ in range(steps):
            goal = self.room + self.rise * on
            self.heater += dt * (goal - self.heater) / self.tau_heater
            self.sensor += dt * (self.heater - self.sensor) / self.tau_sensor
        return self.sensor


def simulate(params, room, t, on):
    model = Model(params, room)
    steps = np.diff(t, prepend=t[0])
    return np.array([model.update(o, s) if s > 0 else model.sensor
                     for o, s in zip(on, steps)])


def to_celsius(adc):
    adc = min(max(adc, 1.0), 1022.0)
    ohms = 10000 * (1023 / adc - 1)
    return 1 / (np.log(ohms / 10000) / 3950 + 1 / 298.15) - 273.15


def stream(port_name, plan, on_sample):
    """Follow the plan and pass each measurement on. The callback may end heating."""
    with serial.Serial(port_name, 115200, timeout=1) as port:
        time.sleep(2.5)  # the Uno restarts when the port opens
        port.reset_input_buffer()
        start_ms, sent, allowed, bad, last = None, 0.0, True, 0, None
        ends = np.cumsum([seconds for seconds, _ in plan])
        t = 0.0
        try:
            while t < ends[-1]:
                wanted = plan[int(np.searchsorted(ends, t, side="right"))][1]
                if time.monotonic() - sent > 1 or wanted != last:
                    last = wanted
                    port.write(b"1" if wanted and allowed else b"0")
                    sent = time.monotonic()
                parts = port.readline().decode("ascii", errors="ignore").strip().split(",")
                try:
                    if parts[0] != "D" or len(parts) != 4:
                        raise ValueError
                    ms, heater, adc = int(parts[1]), int(parts[2]), float(parts[3])
                except ValueError:
                    bad += 1
                    if bad > 10:
                        sys.exit("No measurements: check the port and the sketch")
                    continue
                bad = 0
                if not 100 < adc < 950:
                    sys.exit("The sensor reading is not plausible: check the wiring")
                start_ms = ms if start_ms is None else start_ms
                t = (ms - start_ms) / 1000
                if on_sample(t, heater, to_celsius(adc)) is False and allowed:
                    allowed = False
                    port.write(b"0")
        finally:
            port.write(b"0")


def save(path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savetxt(path, np.array(rows, dtype=float), delimiter=",", header=header,
               comments="", fmt="%.3f")


def shade(axis, t, on):
    axis.fill_between(t, 0, 1, where=np.array(on) > 0, color="tab:orange", alpha=0.15,
                      transform=axis.get_xaxis_transform(), label="Heater on")


def fit(t, on, temp):
    def residuals(p):
        return simulate(p[:3], p[3], t, on) - temp

    start = [max(temp.max() - temp[0], 1), 20, 7, temp[0]]
    result = least_squares(residuals, start, x_scale=[5, 20, 5, 1],
                           bounds=([0.2, 1, 0.5, 0], [60, 300, 100, 50]))
    return result.x, float(np.sqrt(np.mean(result.fun**2)))


def calibrate(port_name):
    rows = []

    def on_sample(t, on, temp):
        rows.append((t, on, temp))
        print(f"\r{t:5.0f} s  heater {'on ' if on else 'off'}  {temp:.2f} C ", end="", flush=True)

    print("Do not touch the parts or breathe on them.")
    stream(port_name, CALIBRATION, on_sample)
    t, on, temp = np.array(rows).T
    save(DATA / "calibration.csv", "t_s,heater,temp_c", rows)
    params, rms = fit(t, on, temp)
    (DATA / "model.json").write_text(json.dumps(
        {"rise": params[0], "tau_heater": params[1], "tau_sensor": params[2], "rms": rms},
        indent=2))
    print(f"\nrise {params[0]:.1f} C, heater {params[1]:.0f} s, sensor {params[2]:.0f} s, "
          f"RMS error {rms:.2f} C")

    figure, axis = plt.subplots(figsize=(10, 5))
    shade(axis, t, on)
    axis.plot(t, temp, ".", markersize=4, label="Real sensor")
    axis.plot(t, simulate(params[:3], params[3], t, on), label="Fitted model")
    axis.set(xlabel="Time (s)", ylabel="Temperature (°C)",
             title=f"Identified heater, RMS error {rms:.2f} °C")
    axis.legend()
    figure.tight_layout()
    DOCS.mkdir(exist_ok=True)
    figure.savefig(DOCS / "calibration.png", dpi=150)
    print("Saved docs/calibration.png")


def run(port_name):
    path = DATA / "model.json"
    if not path.exists():
        sys.exit("Run calibrate first")
    saved = json.loads(path.read_text())
    params = (saved["rise"], saved["tau_heater"], saved["tau_sensor"])
    limit = max(MIN_LIMIT, 4 * saved["rms"])
    print(f"A gap above {limit:.1f} C for {FAULT_SECONDS:.0f} s counts as a fault")

    rows, room = [], []
    state = {"model": None, "last": 0.0, "since": None, "fault": None}

    plt.ion()
    figure, axis = plt.subplots(figsize=(10, 5))
    real, = axis.plot([], [], ".", markersize=4, label="Real sensor")
    twin, = axis.plot([], [], color="tab:green", label="Twin: expected")
    axis.set(xlabel="Time (s)", ylabel="Temperature (°C)", title="Measuring the room...")
    axis.legend(loc="upper left")

    def on_sample(t, on, temp):
        if state["model"] is None:
            room.append(temp)
            if t >= 8:
                state["model"] = Model(params, float(np.median(room)))
            state["last"] = t
            return True
        expected = state["model"].update(on, t - state["last"])
        state["last"] = t
        rows.append((t, on, temp, expected))
        recent = [r[2] - r[3] for r in rows[-3:]]
        gap = float(np.mean(recent))
        if abs(gap) <= limit:
            state["since"] = None
        elif state["since"] is None:
            state["since"] = t
        if state["fault"] is None and state["since"] is not None \
                and t - state["since"] >= FAULT_SECONDS:
            state["fault"] = t
            axis.axvline(t, color="tab:red", label="Fault detected: heater off")
            axis.legend(loc="upper left")
            print(f"\nFAULT at {t:.1f} s: {gap:+.1f} C from expected, heater off")

        data = np.array(rows)
        real.set_data(data[:, 0], data[:, 2])
        twin.set_data(data[:, 0], data[:, 3])
        axis.relim()
        axis.autoscale_view()
        axis.set_title("FAULT: heater switched off" if state["fault"]
                       else f"Healthy, gap {gap:+.1f} °C",
                       color="tab:red" if state["fault"] else "tab:green")
        figure.canvas.draw_idle()
        figure.canvas.flush_events()
        return state["fault"] is None

    stream(port_name, RUN, on_sample)
    t, on = np.array(rows)[:, 0], np.array(rows)[:, 1]
    shade(axis, t, on)
    axis.legend(loc="upper left")
    figure.tight_layout()
    save(DATA / "run.csv", "t_s,heater,temp_c,expected_c", rows)
    DOCS.mkdir(exist_ok=True)
    figure.savefig(DOCS / "run.png", dpi=150)
    print("\nSaved docs/run.png and data/run.csv")
    if state["fault"] is None:
        print("No fault detected")
    plt.ioff()
    plt.show()


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("calibrate", "run"):
        sys.exit(__doc__)
    calibrate(sys.argv[2]) if sys.argv[1] == "calibrate" else run(sys.argv[2])

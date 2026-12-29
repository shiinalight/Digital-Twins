"""Calibrate the potentiometer, run the step sequence and save it as CSV.

    python twin/record.py /dev/cu.usbmodemXXXX data/steps.csv
"""

import sys
import time
from pathlib import Path

import numpy as np
import serial

from fit import HOLD_S, STEPS

LOW, HIGH = 30, 150  # calibration angles, away from the end stops


def collect(port, seconds):
    """Return the measurements (ms, command, adc) received in this time."""
    rows = []
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        text = port.readline().decode("ascii", errors="ignore").strip()
        if text == "ERR":
            raise RuntimeError("The Arduino rejected a command")
        parts = text.split(",")
        if len(parts) == 4 and parts[0] == "D":
            try:
                rows.append([int(p) for p in parts[1:]])
            except ValueError:
                pass  # damaged line
    return rows


def move(port, angle, seconds):
    port.write(f"S{angle}\n".encode())
    return collect(port, seconds)


def settled_adc(port, angle):
    rows = move(port, angle, 1.5)
    if len(rows) < 50:
        raise RuntimeError("Too few measurements: check the port and the sketch")
    return np.median([row[2] for row in rows[-30:]])


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    path = Path(sys.argv[2])

    with serial.Serial(sys.argv[1], 115200, timeout=0.1) as port:
        time.sleep(2.5)  # the Uno restarts when the port opens
        port.reset_input_buffer()

        adc_low = settled_adc(port, LOW)
        adc_high = settled_adc(port, HIGH)
        print(f"ADC at {LOW} deg: {adc_low:.0f}, at {HIGH} deg: {adc_high:.0f}")
        if abs(adc_high - adc_low) < 50:
            sys.exit("The potentiometer hardly moves: check the coupling and wiring")

        move(port, STEPS[0], 1.5)
        rows = []
        for angle in STEPS:
            rows += move(port, angle, HOLD_S)

    data = np.array(rows, dtype=float)
    t = (data[:, 0] - data[0, 0]) / 1000
    angle = LOW + (data[:, 2] - adc_low) * (HIGH - LOW) / (adc_high - adc_low)

    path.parent.mkdir(parents=True, exist_ok=True)
    np.savetxt(path, np.column_stack([t, data[:, 1], angle]), delimiter=",",
               header="t_s,command_deg,angle_deg", comments="", fmt="%.3f")
    print(f"Saved {len(t)} samples to {path}")


if __name__ == "__main__":
    main()

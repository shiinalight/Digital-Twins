# Servo digital twin

A digital twin of a small hobby servo (SG90). It predicts how a healthy servo should move, compares that with the measured angle, and commands a safe position when the servo is blocked.

**The twin currently runs on a simulated servo.** The firmware, wiring and serial link run on real hardware, but I don't have a usable measurement of the real servo's position yet (see [What I learned](#what-i-learned)).

<img src="docs/live.gif" alt="Animation of the simulated servo and its twin" width="640">

*Simulated run. Blue is the servo, green is where the twin expects it to be. When the servo is blocked, the two separate and the twin stops it.*

## Interactive demo

<a href="https://shiinalight.github.io/digital-twins/servo/demo/"><img src="docs/demo.gif" alt="The interactive demo: sweeping, blocking and taking the model apart" width="700"></a>

**[Open the demo](https://shiinalight.github.io/digital-twins/servo/demo/)**

The page in [`demo/`](demo) runs the same model and twin in the browser, on a 3D model of the [mount](hardware). You can move the servo, block it with a pencil and take the mount apart. The moment of impact plays in slow motion, because the twin reacts in about 0.1 s.

To run it locally:

```
python -m http.server -d demo
```

Then open http://localhost:8000.

## Status

| Part | Tested on |
|---|---|
| Arduino firmware, serial commands, wiring | Real hardware |
| Servo moving on command from the PC | Real hardware |
| Parameter identification | Simulated servo |
| Kalman filter and fault detection | Simulated servo |
| Interactive demo | Simulated servo |
| [Mount and coupler](hardware) for the potentiometer | Designed in CAD, not printed yet |
| Measured position of the real servo | Not done yet |

## How it works

1. **Model** (`servo_model.py`): a second-order system with a speed limit and a dead time.
2. **Identification** (`fit.py`): finds natural frequency, damping, maximum speed and dead time from a series of steps, using least squares. Small steps reveal the dynamics, large steps the speed limit.
3. **Twin** (`live.py`): runs two things next to the servo:
   - a free-running model that says where a healthy servo would be
   - a Kalman filter that estimates where the servo really is
4. **Fault detection**: if the two differ by more than 8° for 50 ms, the twin reports a fault and commands the last measured position.

## The simulation

### What is simulated

A simulated servo takes the place of the real one. It receives angle commands and returns a noisy angle reading every 10 ms, as a real servo with a position sensor would.

The servo and the twin use the same type of model, but the twin doesn't get the servo's parameters. It has to identify them first.

$$\ddot{\theta} = \omega_n^2 (u(t - T_d) - \theta) - 2 \zeta \omega_n \dot{\theta}, \qquad |\dot{\theta}| \le v_{max}$$

Here $\theta$ is the angle, $u$ the command, $T_d$ the dead time and $v_{max}$ the maximum speed. The model is calculated in steps of 1 ms.

### Step 1: identify the servo

The servo follows a series of small and large steps, and `fit.py` finds the parameters that reproduce the recording best.

| Parameter | True | Identified |
|---|---|---|
| Natural frequency $\omega_n$ | 32 rad/s | 32.6 rad/s |
| Damping ratio $\zeta$ | 0.75 | 0.76 |
| Maximum speed $v_{max}$ | 330 °/s | 330 °/s |
| Dead time $T_d$ | 30 ms | 30 ms |

### Step 2: run the twin and block the servo

<img src="docs/live.png" alt="Angles and gap during the simulated run" width="600">

| Time | What happens |
|---|---|
| 0–5 s | The servo moves between 60° and 150°. The twin follows closely and the gap stays near zero. |
| 5.00 s | Command to move from 60° to 150°. |
| 5.15 s | An obstacle stops the servo at 100°. The twin still expects it to move on, so the gap grows. |
| 5.24 s | The gap has been above 8° for 50 ms. The twin reports a fault and commands the measured position, 101°. |
| After | The servo holds its position and no longer pushes against the obstacle. |

The lower plot shows the gap between the expected and the estimated angle, with the 8° limits in red.

### Two design decisions

**Why two estimates?** The Kalman filter corrects itself with every measurement, so it follows the servo even when it is blocked. The free-running model ignores the measurements and keeps showing what a healthy servo would do. Only the difference between the two reveals the fault.

**Why command the measured angle and not the filtered one?** The filter also trusts the model, which still expects movement. At the moment of detection its estimate was about 113° although the servo was stuck at 100°, so using it would have kept the servo pushing.

### Limits

- The sensor noise is 0.5° (standard deviation). Before the fault, the Kalman filter reduced the RMS error from 0.46° to 0.27°.
- The servo and the twin share the same model structure. A real servo also has friction, backlash and a changing load, so I expect larger errors there.
- The 8° and 50 ms limits are chosen for this simulation and need to be tuned on hardware.

## Hardware

<img src="docs/setup.jpg" alt="Two Arduino Unos, a servo and a potentiometer on a breadboard" width="420">

| From | To |
|---|---|
| Uno 1 `D9` | Servo signal |
| Uno 2 `5V` | Servo power |
| Uno 2 `GND` | Servo ground and Uno 1 `GND` |
| Uno 1 `5V`, `A0`, `GND` | Potentiometer |

The second Uno only supplies power, so that the servo's current peaks don't disturb the measuring board. The two `5V` pins must not be connected.

The firmware accepts `S0` to `S180` at 115200 baud, answers `OK` or `ERR`, and sends time, command and sensor reading 100 times per second. The command format is the same as in my [FPGA servo controller](https://github.com/shiinalight/fpga-uart-servo).

## Run it

No hardware needed:

```
pip install -r requirements.txt
python twin/fit.py
python twin/live.py
python twin/animate.py
```

With hardware and a position sensor on `A0`, upload `firmware/servo_twin`, then:

```
python twin/record.py <port> data/steps.csv
python twin/fit.py data/steps.csv
```

## What I learned

The plan was to measure the servo with the potentiometer. The electronics worked, but the servo arm only spun against the end of the potentiometer shaft without turning it, so the reading didn't change. Without a proper coupler there is no torque transfer and no usable measurement.

That led to a [3D-printable mount](hardware) that holds both parts on one axis and joins them with a coupler:

<a href="hardware"><img src="docs/mount.png" alt="CAD model of the servo and potentiometer mount" width="480"></a>

## Next steps

- Print the [mount](hardware) and measure the real position with the potentiometer
- Identify the real servo and compare its parameters with the simulation
- Run the fault detection on hardware

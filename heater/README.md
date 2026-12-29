# Heater digital twin

A digital twin of a small heater, running live on real hardware. Three resistors heat a thermistor. The twin predicts the temperature, compares it with the measurement, and switches the heater off when the two no longer agree.

<img src="docs/run.png" alt="Real temperature and twin prediction during a live run" width="640">

*Live run on real hardware. At about 91 s I blew on the sensor. The twin reported a fault at 97.5 s, 2.9 °C below the expected value, and switched the heater off.*

## How it works

1. **Measure:** the Uno reads the thermistor twice per second, averages 32 samples each time and sends the result over USB.
2. **Identify:** `calibrate` heats and cools the system once and fits a thermal model to the recording.
3. **Predict:** `run` measures the room temperature and then calculates what the sensor should show, using only the heater state.
4. **Detect and react:** if the measurement is more than 2.1 °C away from the prediction for 3 s, the twin reports a fault and switches the heater off.

Data flows both ways: the hardware sends its state to the twin, and the twin controls the hardware.

## The model

Heat flows from the resistors to the sensor and to the room:

$$\tau_h \dot{T}_h = T_{room} + \Delta T \cdot u - T_h, \qquad \tau_s \dot{T}_s = T_h - T_s$$

Here $u$ is the heater state (0 or 1), $T_h$ the heater temperature and $T_s$ the sensor temperature.

<img src="docs/calibration.png" alt="Calibration recording and fitted model" width="600">

| Parameter | Identified from the real recording |
|---|---|
| Final temperature rise $\Delta T$ | 5.7 °C |
| Heater time constant $\tau_h$ | 36 s |
| Sensor time constant $\tau_s$ | 1 s |
| RMS error of the fit | 0.53 °C |

The fault limit is four times this RMS error, so a noisier calibration makes the twin less sensitive.

## Hardware

| From | Through | To |
|---|---|---|
| `5V` | thermistor (10 kΩ NTC) | `A0` |
| `A0` | 10 kΩ | `GND` |
| `D9` | 330 Ω | `GND` |
| `D10`, `D11` | 220 Ω each | `GND` |

The resistors touch the thermistor. Each pin supplies less than 25 mA. The firmware switches the heater off if the PC stops sending commands for 5 s or if the sensor gets hotter than about 50 °C.

## Run it

Upload `firmware/heater_twin`, close the Serial Monitor, then:

```
pip install -r requirements.txt
python twin/heater_twin.py calibrate <port>
python twin/heater_twin.py run <port>
```

Let the parts cool down for a few minutes between the two steps.

## What I learned

- **A missing ground can look like a sensor fault.** The readings were fine with the heater off and nonsense with it on. The ground rail wasn't connected to the Uno, and the heater pins were acting as ground whenever they were low.
- **The heater disturbs the measurement.** The reading jumps by about 0.6 °C at the moment the heater switches, which is too fast to be real heat. It is an electrical effect of the heater current.
- **The room is part of the system.** The calibration has a dip at 50 to 65 s although the heater was on, probably from moving air. The model doesn't include this.

## Limits and next steps

- Switch the heater off briefly during each measurement to remove the jump
- Calibrate inside a small enclosure, to lower the RMS error and the fault limit
- Test more faults, such as a disconnected heater resistor, and measure the false alarm rate. So far this is one calibration and one live run

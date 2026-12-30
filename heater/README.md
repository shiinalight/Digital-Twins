# Heater digital twin

**A digital twin that notices when a heater behaves wrongly, even when its temperature looks normal, and switches it off.**

Three resistors warm a temperature sensor. A physical model runs on the PC at the same time and predicts what the sensor should show. If reality stops following the prediction, the twin steps in.

<img src="docs/run.png" alt="Real temperature and twin prediction during a live run" width="680">

*Live run on real hardware. At about 91 s I blew on the sensor. At 97.5 s the twin reported a fault and switched the heater off.*

## Why not just use a temperature limit?

Because a limit would have missed it. When the twin raised the alarm, the sensor showed **29.4 °C**. The heater had passed the same temperature about 70 seconds earlier while warming up normally.

The number itself was fine. It was only wrong **for that moment**: after 87 seconds of heating, the twin expected 32.4 °C. You can only see that if you know how the system should behave.

| Time | Real sensor | Twin | What happens |
|---|---|---|---|
| 10 s | 27.3 °C | 27.3 °C | Heater switches on |
| 28 s | 29.4 °C | 29.4 °C | Healthy |
| 88 s | 31.7 °C | 32.2 °C | Healthy, small gap |
| 91 s | falling | 32.3 °C | Airflow cools the sensor |
| **97.5 s** | **29.4 °C** | **32.4 °C** | **Fault: heater switched off** |

*Values read from the plot. The gap is averaged over three samples, which gave 2.9 °C at the alarm.*

## How it works

```mermaid
flowchart LR
    H["Heater and thermistor<br>(real)"] -->|temperature| U["Arduino Uno"]
    U -->|"2 samples per second"| G{"Gap above 2.1 °C<br>for 3 s?"}
    U -->|heater state| M["Thermal model<br>(virtual)"]
    M -->|expected temperature| G
    G -->|"yes: heater off"| U
    U -->|power| H
```

Data flows in both directions without anyone stepping in: the hardware updates the twin, and the twin controls the hardware. That is the usual difference between a digital twin and a simulation or a dashboard.

The model never sees the measured temperature during a run. It gets the room temperature at the start and the heater state, and calculates the rest. If it corrected itself with the measurements, it would follow the fault and hide it.

## The circuit

<img src="docs/setup.jpg" alt="Arduino Uno and breadboard with three heater resistors, thermistor and 10 kOhm resistor" width="480">

| From | Through | To |
|---|---|---|
| `5V` | thermistor (10 kΩ NTC) | `A0` |
| `A0` | 10 kΩ | `GND` |
| `D9` | 330 Ω | `GND` |
| `D10`, `D11` | 220 Ω each | `GND` |

The thermistor and the 10 kΩ resistor form a voltage divider. When the sensor gets warmer, its resistance falls and the voltage at `A0` rises. The resistors lean against the thermistor and give off about 0.3 W together.

## The model

Heat behaves like current in an RC circuit, which makes this a circuit problem:

| Thermal | Electrical |
|---|---|
| Temperature | Voltage |
| Heat flow | Current |
| Heat capacity of the parts | Capacitor |
| Heat loss to the room | Resistor |

The result is two low-pass filters in series, one for the heater and one for the sensor:

$$\tau_h \dot{T}_h = T_{room} + \Delta T \cdot u - T_h, \qquad \tau_s \dot{T}_s = T_h - T_s$$

Here $u$ is the heater state (0 or 1), $T_h$ the heater temperature and $T_s$ the sensor temperature.

### Finding the parameters

I didn't look the parameters up. `calibrate` heats the system for 100 s, lets it cool down, and finds the values that reproduce the recording best, using least squares.

<img src="docs/calibration.png" alt="Calibration recording and fitted model" width="620">

| Parameter | Result | Meaning |
|---|---|---|
| $\Delta T$ | 5.7 °C | Final temperature rise |
| $\tau_h$ | 36 s | How slowly the heater warms up and cools down |
| $\tau_s$ | 1 s | How slowly the sensor follows |
| RMS error | 0.53 °C | Typical gap between model and reality |

The RMS error also sets the alarm. The limit is four times this error, so the twin only reacts to gaps that are clearly larger than its own inaccuracy.

## Debugging: the sensor that only worked when the heater was off

At first, the readings were perfect with the heater off and nonsense with it on. It looked like a broken sensor. This is my own log from before and after the fix:

<img src="docs/debugging.png" alt="Sensor voltage before and after connecting the ground rail" width="700">

*Voltage calculated from the logged readings.*

The voltage jumped to 5 V within one second, and no heater warms up that fast. So the cause had to be electrical.

**The ground rail wasn't connected to the Uno.** With the heater off, its three pins were at 0 V and acted as ground through the resistors, so everything looked fine. With the heater on, the same pins pulled the whole rail up to 5 V, and the sensor with it. The heater wasn't heating either, because no current could flow.

One reliable ground connection fixed both.

## Safety

The firmware doesn't rely on the PC. It switches the heater off by itself if

- no command arrives for 5 s, for example because the cable is pulled or the program crashes
- the sensor gets hotter than about 50 °C

Each pin supplies less than 25 mA.

## Run it

1. Build the circuit and upload `firmware/heater_twin`.
2. Close the Serial Monitor, because only one program can use the port.
3. Calibrate once, without touching the parts or breathing on them (4 minutes):

```
pip install -r requirements.txt
python twin/heater_twin.py calibrate <port>
```

4. Let it cool down for a few minutes, then start the twin (3 minutes):

```
python twin/heater_twin.py run <port>
```

5. After about 90 s, blow on the sensor and watch the twin react.

## Limits

- **The heater disturbs the measurement.** The reading jumps by about 0.6 °C at the moment the heater switches. That is too fast to be heat, so it is an electrical effect of the heater current. It also affects the fitted sensor time constant of 1 s, which shouldn't be taken literally.
- **Moving air is not in the model.** The calibration dips between 50 and 65 s although the heater was on, probably because of a draft. This raises the RMS error and makes the twin less sensitive.
- **Few tests so far.** These results come from one calibration and one live run. I haven't measured the false alarm rate yet.

## Next steps

- Pause the heater briefly during each measurement to remove the jump
- Calibrate in a small enclosure and compare the RMS error
- Test other faults, such as a disconnected resistor, and find out whether the twin can tell them apart

## Next version: a whole board (planned)

<a href="board"><img src="board/docs/fan-off.jpg" alt="Concept render of a heater board coloured by temperature" width="680"></a>

*Concept render with simulated temperatures. The board is not built yet.*

This twin follows one temperature at one point. The [next version](board) would use a custom board with four heaters, eight sensors and a fan, and predict the temperature everywhere on it.

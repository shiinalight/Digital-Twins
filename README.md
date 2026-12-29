# Digital twins

Small digital twins built with an Arduino Uno and Python. Each one follows the same steps: model a physical system, identify its parameters from data, run the model alongside the system, and detect when the two no longer agree.

| Project | What it is | Status |
|---|---|---|
| [heater](heater) | Resistor heater with a thermistor: thermal model, live prediction and automatic shutdown | Runs live on real hardware |
| [servo](servo) | Hobby servo with parameter identification, Kalman filter and fault detection | Firmware runs on hardware, twin runs on a simulated servo |

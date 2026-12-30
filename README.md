# Digital twins

Two small digital twins built with an Arduino Uno and Python. Each one runs a physical model next to a system, notices when the two no longer agree, and reacts.

## [Heater](heater): live on real hardware

<a href="heater"><img src="heater/docs/run.png" alt="Heater twin detecting a fault" width="600"></a>

A thermal model predicts how a small heater should warm up. When I blew on the sensor, the twin switched the heater off, although the temperature itself still looked normal.

## [Servo](servo): in simulation

<a href="https://shiinalight.github.io/digital-twins/servo/demo/"><img src="servo/docs/demo.gif" alt="Interactive 3D demo: a pencil blocks the servo arm and the twin stops it" width="700"></a>

**[Try it in your browser](https://shiinalight.github.io/digital-twins/servo/demo/)**: move the servo, block it with a pencil and take the mount apart.

A motion model and a Kalman filter detect when a servo is blocked and stop it from pushing. The firmware runs on hardware, and the twin runs on a simulated servo.

## [Thermal board](thermal-board): planned

<a href="thermal-board"><img src="thermal-board/docs/fan-off.jpg" alt="Concept render of a circuit board coloured by temperature" width="700"></a>

The next step: a twin that predicts the temperature of a whole circuit board instead of a single point. This is a concept render with simulated temperatures. The board is not built yet.

## The shared idea

1. **Model** the system with a few physical parameters
2. **Identify** those parameters from a recording instead of guessing them
3. **Predict** how a healthy system would behave
4. **Compare** the prediction with the measurement
5. **React** when the gap is too large for too long

| | Heater | Servo |
|---|---|---|
| Model | Two low-pass filters in series | Second-order system with speed limit and dead time |
| Data | Real sensor | Simulated sensor |
| Fault | Airflow cools the sensor | Obstacle blocks the arm |
| Reaction time | About 6 s | 0.09 s |
| Reaction | Heater off | Hold position |

# Digital twins

Two small digital twins built with an Arduino Uno and Python. Each one runs a physical model next to a system, notices when the two no longer agree, and reacts.

## [Heater](heater): live on real hardware

<a href="heater"><img src="heater/docs/run.png" alt="Heater twin detecting a fault" width="600"></a>

A thermal model predicts how a small heater should warm up. When I blew on the sensor, the twin switched the heater off, although the temperature itself still looked normal.

Next version, planned: [a heater board](heater/board) where the twin predicts the temperature of the whole board instead of a single point.

## [Servo](servo): in simulation

<a href="servo"><img src="servo/docs/live.gif" alt="The simulated servo is blocked and its twin detects it" width="61.5%"></a> <a href="servo/hardware"><img src="servo/docs/mount.png" alt="CAD model of the 3D-printable servo and potentiometer mount" width="36.45%"></a>

*Left: simulated run. Blue is the servo, green is where the twin expects it to be. Right: the [3D-printable mount](servo/hardware) for measuring the real servo, designed but not printed yet.*

A motion model and a Kalman filter detect when a servo is blocked and stop it from pushing. The firmware runs on hardware, and the twin runs on a simulated servo.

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

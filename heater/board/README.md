# Heater board twin (concept)

The next version of my [heater twin](..): a circuit board with four heaters, eight temperature sensors and a fan. The twin would predict the temperature of the whole board, not just one point.

**Status:** concept only. There is no board, firmware or interactive demo yet. The pictures are renders with simulated temperatures.

## Fan on

![Render of the board with the fan on, hottest point 66 °C](docs/fan-on.jpg)

## Fan off

![Render of the board with the fan off, hottest point 102 °C](docs/fan-off.jpg)

The heater power is the same in both pictures: 3.5 W in total. Only the air speed changes, from 2 m/s to 0.

## Close-up

![Close-up render of two heaters and the sensors next to them](docs/close-up.jpg)

## What the pictures are based on

- **Temperatures:** a simplified steady-state heat model of a 90 × 60 mm board. Not measured.
- **Air lines:** drawn for illustration, not simulated.
- **Board layout:** a placeholder until the board is designed in KiCad.

## Plan

1. Interactive 3D demo in the browser, running on the heat model
2. A neural network trained on the simulation, compared with it for speed and error
3. A real board designed in KiCad, sending live sensor data to the twin

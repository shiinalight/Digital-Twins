# Servo and potentiometer mount

A 3D-printable mount that holds an SG90 servo and a rotary potentiometer on one axis, so that the potentiometer can measure the servo's real angle.

**Status: designed, not printed yet.** The sizes below come from a photo and typical datasheet values. Measure your parts before printing.

<img src="../docs/mount.png" alt="CAD model of the mount with servo, coupler and potentiometer" width="560">

## Files

| File | What it is |
|---|---|
| `mount.stl` | Base plate with both walls, about 16 g PLA |
| `coupler.stl` | Joins the servo arm to the potentiometer shaft, about 3 g PLA |
| `servo_pot_mount.step` | Whole assembly, editable in most CAD programs |

## How it works

<img src="../docs/mount_section.png" alt="Section through the axis" width="560">

- **Servo side:** the two-sided servo arm sits in a pocket in the coupler. Four small ribs press on it to take up play.
- **Potentiometer side:** a slit collar grips the 6 mm shaft. A 2.5 mm cable tie fits in its groove if it slips.
- **Alignment:** the hole for the potentiometer's thread is 0.4 mm too large on purpose. The potentiometer finds the servo's center before its nut is tightened.

## Measure first

| Size | Designed for |
|---|---|
| Potentiometer shaft diameter | 6 mm |
| Potentiometer thread diameter | 7 mm |
| Mounting face to shaft tip | 20 mm |
| Potentiometer body diameter | 16.5 mm |
| Servo | Standard SG90 with two-sided arm |

## Print

- PLA, 0.4 mm nozzle, 0.2 mm layers, both parts in the orientation of the STL files, no supports
- Mount: 3 walls, 25 % infill
- Coupler: 4 walls, 100 % infill

Print the coupler first. It is small, and it shows whether both fits are right.

## Assemble

1. Turn the potentiometer until the reading is about 512, then unplug it.
2. Hold the nut, washer and coupler inside the round wall, and push the potentiometer through from outside, terminals up. Leave the nut loose.
3. With no arm on, send `S90` to the servo, then unplug it.
4. Push the arm on in line with the coupler and fix it with its center screw.
5. Lower the servo into the notch, slide it toward the coupler and screw it to the wall.
6. Move the potentiometer until nothing bends, then tighten the nut.
7. Power up and send `S60`, then `S120`. The reading should change clearly and return when `S60` is repeated.

Unplug the servo if it buzzes or gets stuck.

## Checked in CAD

- No collisions over the full 180° of travel
- At least 2.3 mm between the coupler and the mount
- No overhangs that need supports

Fit, play and grip can only be tested on a printed part.

// The servo model and twin from ../twin/live.py, for the browser.

const DT = 0.001; // s
export const SAMPLE_S = 0.01;
const SUBSTEPS = Math.round(SAMPLE_S / DT);
const NOISE_DEG = 0.5;
const FAULT_LIMIT_DEG = 8;
const FAULT_SAMPLES = 5; // 50 ms

export const BLOCK_ANGLE = 100;

const SERVO = { wn: 32, zeta: 0.75, maxSpeed: 330, delay: 0.03 };
const IDENTIFIED = { wn: 32.6, zeta: 0.76, maxSpeed: 330, delay: 0.03 };

function noise() {
  const r = Math.sqrt(-2 * Math.log(1 - Math.random()));
  return NOISE_DEG * r * Math.cos(2 * Math.PI * Math.random());
}

function step(p, angle, speed, goal) {
  speed += (p.wn ** 2 * (goal - angle) - 2 * p.zeta * p.wn * speed) * DT;
  const limited = Math.abs(speed) > p.maxSpeed;
  speed = Math.max(-p.maxSpeed, Math.min(p.maxSpeed, speed));
  return [angle + speed * DT, speed, limited];
}

class DelayLine {
  constructor(delay, start) {
    this.queue = new Array(Math.round(delay / DT)).fill(start);
  }
  push(command) {
    this.queue.push(command);
    return this.queue.shift();
  }
}

export class Simulation {
  constructor(angle) {
    this.command = angle;
    this.angle = this.measured = this.expected = angle;
    this.speed = this.expectedSpeed = 0;
    this.servoDelay = new DelayLine(SERVO.delay, angle);
    this.twinDelay = new DelayLine(IDENTIFIED.delay, angle);
    this.x = [angle, 0]; // Kalman estimate: angle, speed
    this.P = [1, 0, 0, 100];
    this.blocked = this.touching = this.fault = false;
    this.gap = this.count = 0;
  }

  // Advances one sample of 10 ms.
  update() {
    for (let i = 0; i < SUBSTEPS; i++) {
      const goal = this.servoDelay.push(this.command);
      [this.angle, this.speed] = step(SERVO, this.angle, this.speed, goal);
      if (this.blocked && this.angle > BLOCK_ANGLE) {
        this.angle = BLOCK_ANGLE;
        this.speed = 0;
        this.touching = true;
      }
    }
    this.measured = this.angle + noise();
    this.updateTwin();
  }

  updateTwin() {
    const p = IDENTIFIED;
    for (let i = 0; i < SUBSTEPS; i++) {
      const goal = this.twinDelay.push(this.command);
      [this.expected, this.expectedSpeed] = step(p, this.expected, this.expectedSpeed, goal);

      const [angle, speed, limited] = step(p, this.x[0], this.x[1], goal);
      const damping = 1 - 2 * p.zeta * p.wn * DT;
      const [a, b, c, d] = limited
        ? [1, 0, 0, 0]
        : [1 - (p.wn * DT) ** 2, damping * DT, -(p.wn ** 2) * DT, damping];
      const [p00, p01, p10, p11] = this.P;
      const m00 = a * p00 + b * p10, m01 = a * p01 + b * p11;
      const m10 = c * p00 + d * p10, m11 = c * p01 + d * p11;
      this.P = [m00 * a + m01 * b + 0.001, m00 * c + m01 * d,
                m10 * a + m11 * b, m10 * c + m11 * d + 200];
      this.x = [angle, speed];
    }

    const [p00, p01, p10, p11] = this.P;
    const k0 = p00 / (p00 + NOISE_DEG ** 2), k1 = p10 / (p00 + NOISE_DEG ** 2);
    const error = this.measured - this.x[0];
    this.x = [this.x[0] + k0 * error, this.x[1] + k1 * error];
    this.P = [p00 - k0 * p00, p01 - k0 * p01, p10 - k1 * p00, p11 - k1 * p01];

    this.gap = this.expected - this.x[0];
    this.count = Math.abs(this.gap) > FAULT_LIMIT_DEG ? this.count + 1 : 0;
    if (this.count >= FAULT_SAMPLES && !this.fault) {
      this.fault = true;
      this.command = Math.round(this.measured); // hold the measured position
    }
  }
}

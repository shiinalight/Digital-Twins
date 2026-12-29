// Servo digital twin: firmware for Arduino Uno
//
// PC -> Uno:  S<angle>\n         angle 0..180, e.g. S90
// Uno -> PC:  OK / ERR           reply to each command
//             D,<ms>,<cmd>,<adc> measurement, 100 times per second
//
// Wiring
//   Servo signal -> D9, servo power -> external 5 V, servo GND -> external GND
//   Potentiometer ends -> Uno 5V and GND, wiper -> A0
//   External GND -> Uno GND (common ground)

#include <Servo.h>

const uint8_t SERVO_PIN = 9;
const uint8_t POT_PIN = A0;

// Conservative pulse range. Many small servos need a wider one for full travel.
// Widen in small steps and stop before the servo buzzes at its end stop.
const int SERVO_MIN_US = 1000;
const int SERVO_MAX_US = 2000;

const unsigned long SAMPLE_PERIOD_MS = 10;

Servo servo;
int commandedAngle = 90;
unsigned long lastSample = 0;

char line[8];
uint8_t lineLength = 0;
bool lineTooLong = false;

// Returns the angle, or -1 if the text is not a valid S<angle> command.
int parseCommand(const char *text, uint8_t length) {
  if (length < 2 || length > 4) return -1;
  if (text[0] != 'S' && text[0] != 's') return -1;
  int angle = 0;
  for (uint8_t i = 1; i < length; i++) {
    if (text[i] < '0' || text[i] > '9') return -1;
    angle = angle * 10 + (text[i] - '0');
  }
  return angle <= 180 ? angle : -1;
}

void moveTo(int angle) {
  commandedAngle = angle;
  servo.writeMicroseconds(map(angle, 0, 180, SERVO_MIN_US, SERVO_MAX_US));
}

void finishLine() {
  if (lineLength == 0 && !lineTooLong) return;  // empty line
  int angle = lineTooLong ? -1 : parseCommand(line, lineLength);
  if (angle >= 0) {
    moveTo(angle);
    Serial.println(F("OK"));
  } else {
    Serial.println(F("ERR"));
  }
  lineLength = 0;
  lineTooLong = false;
}

void readSerial() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      finishLine();
    } else if (lineLength < sizeof(line)) {
      line[lineLength++] = c;
    } else {
      lineTooLong = true;
    }
  }
}

void setup() {
  Serial.begin(115200);
  moveTo(90);  // set the pulse width before the servo is switched on
  servo.attach(SERVO_PIN, SERVO_MIN_US, SERVO_MAX_US);
  moveTo(90);
}

void loop() {
  readSerial();
  unsigned long now = millis();
  if (now - lastSample >= SAMPLE_PERIOD_MS) {
    lastSample += SAMPLE_PERIOD_MS;
    Serial.print(F("D,"));
    Serial.print(now);
    Serial.print(',');
    Serial.print(commandedAngle);
    Serial.print(',');
    Serial.println(analogRead(POT_PIN));
  }
}

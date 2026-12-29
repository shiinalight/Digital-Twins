// Heater digital twin: firmware for Arduino Uno
//
// PC -> Uno:  1 = heater on, 0 = heater off (repeat at least every 5 s)
// Uno -> PC:  D,<ms>,<heater>,<adc> twice per second
//
// Wiring
//   5V - thermistor - A0 - 10 kOhm - GND
//   D9, D10, D11 each - 220 or 330 Ohm resistor - GND

const uint8_t SENSOR_PIN = A0;
const uint8_t FIRST_HEATER = 9;
const uint8_t LAST_HEATER = 11;

const unsigned long SAMPLE_PERIOD_MS = 500;
const unsigned long COMMAND_TIMEOUT_MS = 5000;  // off if the PC goes silent
const float MAX_ADC = 760.0;                    // about 50 degrees C

bool heaterOn = false;
unsigned long lastCommand = 0;
unsigned long lastSample = 0;

void setHeater(bool on) {
  heaterOn = on;
  for (uint8_t pin = FIRST_HEATER; pin <= LAST_HEATER; pin++) {
    digitalWrite(pin, on ? HIGH : LOW);
  }
}

float readSensor() {
  long sum = 0;
  for (int i = 0; i < 32; i++) {
    sum += analogRead(SENSOR_PIN);
    delay(1);
  }
  return sum / 32.0;
}

void setup() {
  Serial.begin(115200);
  for (uint8_t pin = FIRST_HEATER; pin <= LAST_HEATER; pin++) {
    pinMode(pin, OUTPUT);
  }
  setHeater(false);
}

void loop() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '0' || c == '1') {
      setHeater(c == '1');
      lastCommand = millis();
    }
  }
  if (heaterOn && millis() - lastCommand > COMMAND_TIMEOUT_MS) setHeater(false);

  if (millis() - lastSample >= SAMPLE_PERIOD_MS) {
    lastSample += SAMPLE_PERIOD_MS;
    float adc = readSensor();
    if (adc > MAX_ADC) setHeater(false);
    Serial.print(F("D,"));
    Serial.print(lastSample);
    Serial.print(',');
    Serial.print(heaterOn ? 1 : 0);
    Serial.print(',');
    Serial.println(adc, 2);
  }
}

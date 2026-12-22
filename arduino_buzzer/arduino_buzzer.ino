// 아빠안잔다 웹앱용 아두이노 UNO 부저 코드
// 부저 + : D8, 부저 - : GND / 웹앱 USB 속도: 9600 baud
// 소리 나는 능동 부저라면 ACTIVE_BUZZER를 true로 변경하세요.
const byte BUZZER_PIN = 8;
const bool ACTIVE_BUZZER = false; // 수동 부저: false / 능동 부저: true

char command[40];
byte cmdLength = 0;
bool alarmActive = false;
bool outputOn = false;
int toneType = 0;
int patternType = 0;
int level = 70;
int currentHz = 0;
unsigned long alarmStartedAt = 0;
unsigned long lastSignalAt = 0;

void silence() {
  noTone(BUZZER_PIN);
  digitalWrite(BUZZER_PIN, LOW);
  outputOn = false;
  currentHz = 0;
}

void parseCommand(char *text) {
  if (strcmp(text, "0") == 0) {
    alarmActive = false;
    silence();
    return;
  }

  int t, p, v;
  if (sscanf(text, "S,%d,%d,%d", &t, &p, &v) == 3) {
    bool wasOff = !alarmActive;
    toneType = constrain(t, 0, 3);
    patternType = constrain(p, 0, 3);
    level = constrain(v, 0, 100);
    lastSignalAt = millis();
    alarmActive = level > 0;
    if (wasOff) alarmStartedAt = millis();
    if (!alarmActive) silence();
  }
  // V,... 명령은 DFPlayer 모듈용이며 이 부저 코드는 처리하지 않습니다.
}

void setup() {
  pinMode(BUZZER_PIN, OUTPUT);
  silence();
  Serial.begin(9600);
}

void loop() {
  while (Serial.available() > 0) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (cmdLength > 0) {
        command[cmdLength] = '\0';
        parseCommand(command);
        cmdLength = 0;
      }
    } else if (cmdLength < sizeof(command) - 1) {
      command[cmdLength++] = ch;
    } else {
      cmdLength = 0;
    }
  }

  // 통신이 중단되면 부저를 자동으로 끕니다.
  if (alarmActive && millis() - lastSignalAt > 2000) {
    alarmActive = false;
  }

  if (!alarmActive) {
    if (outputOn) silence();
    return;
  }

  unsigned long elapsed = millis() - alarmStartedAt;
  bool pulseOn = false;
  if (patternType == 0) {
    unsigned long phase = elapsed % 1100;
    pulseOn = phase < 170 || (phase >= 340 && phase < 510);
  } else if (patternType == 1) {
    pulseOn = elapsed % 700 < 360;
  } else if (patternType == 2) {
    pulseOn = elapsed % 1400 < 960;
  } else {
    pulseOn = true;
  }

  int hz = 1050;
  if (toneType == 1) hz = 600;
  if (toneType == 2) hz = 1650;
  if (toneType == 3) hz = ((elapsed / 250) % 2 == 0) ? 840 : 1500;

  if (!pulseOn) {
    if (outputOn) silence();
  } else if (ACTIVE_BUZZER) {
    if (!outputOn) digitalWrite(BUZZER_PIN, HIGH);
    outputOn = true;
  } else {
    if (!outputOn || currentHz != hz) tone(BUZZER_PIN, hz);
    outputOn = true;
    currentHz = hz;
  }
}

// SmartStock | Teste 1: a placa liga, recebe programa e fala pela serial.
// Rode com NADA ligado nos pinos, só o cabo USB.
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200
//
// Funcionou se: o LED azul da placa pisca e o Monitor Serial mostra os dados do chip.
// Algumas DevKit não têm LED no GPIO 2; nesse caso vale só a serial.

const int LED_PLACA = 2;

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(LED_PLACA, OUTPUT);

  Serial.println();
  Serial.println("=== SmartStock | Teste 1: placa ===");
  Serial.printf("Chip: %s rev %d, %d nucleos, %lu MHz\n",
                ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(),
                (unsigned long)ESP.getCpuFreqMHz());
  Serial.printf("Flash: %lu MB | RAM livre: %lu KB\n",
                (unsigned long)(ESP.getFlashChipSize() / (1024 * 1024)),
                (unsigned long)(ESP.getFreeHeap() / 1024));
  Serial.println("Se voce esta lendo isto, upload e serial OK.");
}

void loop() {
  digitalWrite(LED_PLACA, HIGH);
  delay(500);
  digitalWrite(LED_PLACA, LOW);
  delay(500);
  Serial.printf("Ligada ha %lu s\n", millis() / 1000);
}

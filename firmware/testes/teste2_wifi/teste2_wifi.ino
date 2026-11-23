// SmartStock | Teste 2: Wi-Fi.
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200
//
// Use o hotspot do celular (o Wi-Fi da faculdade pode bloquear dispositivos).
// O ESP32 só enxerga redes de 2,4 GHz:
//   iPhone: Ajustes > Acesso Pessoal > ligar "Maximizar Compatibilidade"
//   Android: Roteador Wi-Fi > Banda > 2,4 GHz
//
// ATENÇÃO: o repositório é público. Não faça commit deste arquivo com a senha preenchida.

#include <WiFi.h>

const char* REDE  = "NOME_DO_HOTSPOT";
const char* SENHA = "SENHA_DO_HOTSPOT";

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println();
  Serial.println("=== SmartStock | Teste 2: Wi-Fi ===");

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  delay(100);

  Serial.println("Redes visiveis (se o seu hotspot nao aparece, ele esta em 5 GHz):");
  int n = WiFi.scanNetworks();
  for (int i = 0; i < n; i++) {
    Serial.printf("  %-32s %4d dBm\n", WiFi.SSID(i).c_str(), WiFi.RSSI(i));
  }

  Serial.printf("Conectando em \"%s\"", REDE);
  WiFi.begin(REDE, SENHA);
  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 20000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("OK! IP: %s | Sinal: %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    Serial.println("No notebook, ligado no MESMO hotspot, rode: ping <IP acima>");
  } else {
    Serial.println("FALHOU. Confira nome e senha e se o hotspot esta em 2,4 GHz.");
  }
}

void loop() {
  static unsigned long ultimo = 0;
  if (millis() - ultimo < 5000) return;
  ultimo = millis();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("Conectado | IP %s | %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  } else {
    Serial.println("Sem conexao. Tentando de novo...");
    WiFi.reconnect();
  }
}

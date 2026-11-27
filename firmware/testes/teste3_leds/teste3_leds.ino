// SmartStock | Teste 3: fita de LED WS2812B.
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200
// Biblioteca: "Adafruit NeoPixel" (Gerenciador de Bibliotecas da Arduino IDE)
//
// Ligação (1 LED por nicho, 9 LEDs em corrente; desenho em ../ligacao-completa.png):
//   LED A1 5V  -> pino 5V do ESP32 (marcado U5), com o ESP32 no USB. NUNCA no 3V3.
//   LED A1 GND -> GND do ESP32
//   LED A1 DI  -> GPIO 23 (de preferência com um resistor de 330 ohms no meio)
//   Do A1 em diante: pads sem texto de um LED -> pads com texto do próximo (GND, DO->DI, 5V).
// Tudo é alimentado pelo USB do ESP32. A fonte externa não é usada.
//
// O que observar:
//   Etapa 1: um LED por vez, de 0 a 8 (A1 a C3). Se a luz para no meio, há solda ou fio ruim ali.
//   Etapa 2: nicho por nicho (A1 a C3). Confira se acende o nicho certo na maquete.
//            Se a ordem sair diferente (fita em zigue-zague), anote: o site precisa saber.
//   Etapa 3: tudo vermelho, verde e azul. Se vermelho e verde vierem trocados, troque NEO_GRB por NEO_RGB.

#include <Adafruit_NeoPixel.h>

const int PINO_FITA = 23;  // DI do LED A1 (montagem real do grupo)
const int NICHOS = 9;
const int LEDS_POR_NICHO = 1;  // 1 LED por quadrado (decidido em 2026-11-23)
const int TOTAL_LEDS = NICHOS * LEDS_POR_NICHO;  // 9
const uint8_t BRILHO = 40;  // 0 a 255. Baixo para poupar a fonte e os olhos.

const char* NOMES[NICHOS] = {"A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"};

Adafruit_NeoPixel fita(TOTAL_LEDS, PINO_FITA, NEO_GRB + NEO_KHZ800);

void pintarNicho(int n, uint32_t cor) {
  for (int i = 0; i < LEDS_POR_NICHO; i++) {
    fita.setPixelColor(n * LEDS_POR_NICHO + i, cor);
  }
}

void tudo(uint32_t cor, const char* nome) {
  Serial.printf("  Tudo %s\n", nome);
  fita.fill(cor);
  fita.show();
  delay(1500);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  fita.begin();
  fita.setBrightness(BRILHO);
  fita.clear();
  fita.show();
  Serial.println();
  Serial.println("=== SmartStock | Teste 3: fita de LED ===");
}

void loop() {
  Serial.println("Etapa 1: um LED por vez");
  for (int i = 0; i < TOTAL_LEDS; i++) {
    fita.clear();
    fita.setPixelColor(i, fita.Color(255, 255, 255));
    fita.show();
    Serial.printf("  LED %d\n", i);
    delay(250);
  }

  Serial.println("Etapa 2: nicho por nicho (verde do site)");
  for (int n = 0; n < NICHOS; n++) {
    fita.clear();
    pintarNicho(n, fita.Color(0, 255, 80));
    fita.show();
    Serial.printf("  Nicho %s (LEDs %d a %d)\n", NOMES[n],
                  n * LEDS_POR_NICHO, n * LEDS_POR_NICHO + LEDS_POR_NICHO - 1);
    delay(1200);
  }

  Serial.println("Etapa 3: cores");
  tudo(fita.Color(255, 0, 0), "vermelho");
  tudo(fita.Color(0, 255, 0), "verde");
  tudo(fita.Color(0, 0, 255), "azul");

  fita.clear();
  fita.show();
  Serial.println("Fim da rodada. Recomecando em 2 s.\n");
  delay(2000);
}

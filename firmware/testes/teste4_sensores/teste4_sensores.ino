// SmartStock | Teste 4: sensores infravermelhos (e LED do nicho, se a fita estiver ligada).
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200
// Biblioteca: "Adafruit NeoPixel"
//
// Ligação de cada sensor (FC-51 ou parecido):
//   VCC -> 3V3 do ESP32   (em 5 V a saída pode mandar 5 V no pino e queimar a entrada)
//   GND -> GND
//   OUT -> GPIO do nicho (tabela abaixo)
//
//   Pinos da montagem real do grupo (2026-11-27):
//   Linha A: A1=27  A2=18  A3=19
//   Linha B: B1=25  B2=26  B3=32
//   Linha C: C1=33  C2=21  C3=22
//
// Coloque a mão em cada nicho. O nome aparece no Monitor Serial e, com a fita ligada,
// o nicho acende em verde enquanto a mão estiver lá. Ajuste o alcance no parafuso
// (trimpot) de cada sensor até ele detectar a mão dentro do nicho, mas não o vizinho.

#include <Adafruit_NeoPixel.h>

const int NICHOS = 9;
const int PINOS_SENSOR[NICHOS] = {27, 18, 19, 25, 26, 32, 33, 21, 22};
const char* NOMES[NICHOS] = {"A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"};

// FC-51 e a maioria dos módulos: a saída vai para LOW quando vê um obstáculo.
// Se o seu sensor indicar "detectado" com a mão FORA, troque para false.
const bool DETECTA_EM_LOW = true;
const unsigned long DEBOUNCE_MS = 50;

const int PINO_FITA = 23;  // DI do LED A1 (montagem real do grupo)
const int LEDS_POR_NICHO = 1;  // 1 LED por quadrado (decidido em 2026-11-23)
Adafruit_NeoPixel fita(NICHOS * LEDS_POR_NICHO, PINO_FITA, NEO_GRB + NEO_KHZ800);

bool estado[NICHOS];            // estado confirmado: true = mão detectada
bool ultimaLeitura[NICHOS];
unsigned long mudouEm[NICHOS];

bool lerSensor(int n) {
  int nivel = digitalRead(PINOS_SENSOR[n]);
  return DETECTA_EM_LOW ? (nivel == LOW) : (nivel == HIGH);
}

void pintarNicho(int n, uint32_t cor) {
  for (int i = 0; i < LEDS_POR_NICHO; i++) {
    fita.setPixelColor(n * LEDS_POR_NICHO + i, cor);
  }
  fita.show();
}

void setup() {
  Serial.begin(115200);
  delay(500);
  fita.begin();
  fita.setBrightness(40);
  fita.clear();
  fita.show();

  Serial.println();
  Serial.println("=== SmartStock | Teste 4: sensores IR ===");

  for (int n = 0; n < NICHOS; n++) {
    // Pull-up: sensor desconectado lê "livre" em vez de ruído.
    pinMode(PINOS_SENSOR[n], INPUT_PULLUP);
    estado[n] = ultimaLeitura[n] = lerSensor(n);
    mudouEm[n] = millis();
    if (estado[n]) {
      Serial.printf("ATENCAO: %s (GPIO %d) ja comeca detectando: algo na frente, "
                    "alcance alto demais ou ligacao errada.\n", NOMES[n], PINOS_SENSOR[n]);
    }
  }
  Serial.println("Passe a mao em cada nicho, de A1 a C3.");
}

void loop() {
  for (int n = 0; n < NICHOS; n++) {
    bool agora = lerSensor(n);
    if (agora != ultimaLeitura[n]) {
      ultimaLeitura[n] = agora;
      mudouEm[n] = millis();
    } else if (agora != estado[n] && millis() - mudouEm[n] >= DEBOUNCE_MS) {
      estado[n] = agora;
      Serial.printf("%s %s (GPIO %d)\n", NOMES[n],
                    agora ? "MAO DETECTADA" : "livre", PINOS_SENSOR[n]);
      pintarNicho(n, agora ? fita.Color(0, 255, 80) : 0);
    }
  }
}

// SmartStock | Firmware do ESP32, versão 1 (sem internet)
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200, com "New Line" ligado
// Biblioteca: "Adafruit NeoPixel"
//
// Cores dos LEDs (regra do grupo, 2026-11-27), na ordem de prioridade:
//   VERMELHO = o sensor não vê nada: nicho sem estoque (o site mostra "zerado").
//   VERDE    = coleta pendente: compraram o produto deste nicho. Apaga quando o sensor percebe
//              que o item saiu (a coleta foi feita) ou quando o QR é lido na saída da câmera.
//              Se o nicho ficar vazio, ele vira vermelho; ao repor o item, o verde não volta.
//   AZUL     = estoque no mínimo ou abaixo. Quem sabe a quantidade é o site.
//   apagado  = nicho com produto e acima do mínimo.
//
// Nesta versão, o que depois vai vir do site é digitado no Monitor Serial:
//   coleta A1   -> acende o verde no A1 (simula uma compra)
//   qr A1       -> confirma a coleta do A1 (simula o QR lido na câmera)
//   minimo A1   -> marca o A1 como estoque mínimo (azul)
//   normal A1   -> tira a marca de mínimo do A1
//   estado      -> mostra os 9 nichos
//   teste       -> acende os 9 LEDs um por um, de A1 a C3
//
// O sensor manda "EVENTO A1 vazio" e "EVENTO A1 com produto" para o Monitor Serial.
// Na versão 2, esses eventos e os comandos passam a ir e vir do servidor pelo Wi-Fi.

#include <Adafruit_NeoPixel.h>

const int NICHOS = 9;
const char* NOMES[NICHOS] = {"A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"};

// Montagem real do grupo. Visto de frente, o A1 fica em cima à direita.
const int PINOS_SENSOR[NICHOS] = {27, 18, 19, 25, 26, 32, 33, 21, 22};
const int PINO_LEDS = 23;   // DI do LED A1; os outros vêm em corrente: A1 = LED 0 ... C3 = LED 8
const uint8_t BRILHO = 60;  // 0 a 255

// HW-201: a saída vai para LOW quando há algo na frente dele.
// Se um nicho mostrar "com produto" estando vazio, troque para false.
const bool DETECTA_EM_LOW = true;

// A leitura precisa ficar igual por este tempo para valer. Evita piscar quando uma mão passa.
const unsigned long ESTAVEL_MS = 800;

Adafruit_NeoPixel leds(NICHOS, PINO_LEDS, NEO_GRB + NEO_KHZ800);

struct Nicho {
  bool temProduto;        // estado confirmado do sensor
  bool ultimaLeitura;
  unsigned long mudouEm;
  bool coleta;            // verde
  bool minimo;            // azul
};
Nicho nichos[NICHOS];

uint32_t VERDE, VERMELHO, AZUL, BRANCO;

bool lerSensor(int i) {
  bool baixo = digitalRead(PINOS_SENSOR[i]) == LOW;
  return DETECTA_EM_LOW ? baixo : !baixo;
}

uint32_t corDoNicho(const Nicho& n) {
  if (!n.temProduto) return VERMELHO;
  if (n.coleta) return VERDE;
  if (n.minimo) return AZUL;
  return 0;
}

const char* nomeDaCor(const Nicho& n) {
  if (!n.temProduto) return "vermelho (sem estoque)";
  if (n.coleta) return "verde (coleta pendente)";
  if (n.minimo) return "azul (estoque minimo)";
  return "apagado";
}

void atualizarLeds() {
  for (int i = 0; i < NICHOS; i++) leds.setPixelColor(i, corDoNicho(nichos[i]));
  leds.show();
}

int acharNicho(String nome) {
  nome.trim();
  nome.toUpperCase();
  for (int i = 0; i < NICHOS; i++) {
    if (nome == NOMES[i]) return i;
  }
  return -1;
}

void mostrarAjuda() {
  Serial.println("Comandos: coleta A1 | qr A1 | minimo A1 | normal A1 | estado | teste");
}

void mostrarEstado() {
  Serial.println("Nicho  Sensor        LED");
  for (int i = 0; i < NICHOS; i++) {
    Serial.printf("%-6s %-13s %s\n", NOMES[i], nichos[i].temProduto ? "com produto" : "vazio", nomeDaCor(nichos[i]));
  }
}

void testeLeds() {
  Serial.println("Teste: um LED por vez, de A1 a C3");
  for (int i = 0; i < NICHOS; i++) {
    leds.clear();
    leds.setPixelColor(i, BRANCO);
    leds.show();
    Serial.printf("  aceso: %s (LED %d)\n", NOMES[i], i);
    delay(600);
  }
  atualizarLeds();
}

void tratarComando(String linha) {
  linha.trim();
  if (linha.length() == 0) return;

  String cmd = linha;
  String arg = "";
  int espaco = linha.indexOf(' ');
  if (espaco > 0) {
    cmd = linha.substring(0, espaco);
    arg = linha.substring(espaco + 1);
  }
  cmd.toLowerCase();

  if (cmd == "estado") { mostrarEstado(); return; }
  if (cmd == "teste")  { testeLeds(); return; }
  if (cmd == "ajuda")  { mostrarAjuda(); return; }

  int i = acharNicho(arg);
  if (i < 0) {
    Serial.println("Nicho invalido. Use A1 a C3, por exemplo: coleta B2");
    return;
  }

  if (cmd == "coleta")      nichos[i].coleta = true;
  else if (cmd == "qr")     nichos[i].coleta = false;
  else if (cmd == "minimo") nichos[i].minimo = true;
  else if (cmd == "normal") nichos[i].minimo = false;
  else {
    Serial.println("Comando desconhecido. Digite: ajuda");
    return;
  }

  atualizarLeds();
  Serial.printf("%s agora: %s\n", NOMES[i], nomeDaCor(nichos[i]));
}

void setup() {
  Serial.begin(115200);

  // Cores puras: misturar azul no verde deixa o LED verde-água.
  VERDE = leds.Color(0, 255, 0);
  VERMELHO = leds.Color(255, 0, 0);
  AZUL = leds.Color(0, 0, 255);
  BRANCO = leds.Color(255, 255, 255);

  leds.begin();
  leds.setBrightness(BRILHO);
  leds.clear();
  leds.show();

  for (int i = 0; i < NICHOS; i++) {
    pinMode(PINOS_SENSOR[i], INPUT_PULLUP);
  }
  delay(100);
  for (int i = 0; i < NICHOS; i++) {
    bool l = lerSensor(i);
    nichos[i] = {l, l, millis(), false, false};
  }

  Serial.println();
  Serial.println("SmartStock ESP32 v1 (sem internet)");
  mostrarAjuda();
  mostrarEstado();
  atualizarLeds();
}

void loop() {
  unsigned long agora = millis();
  bool mudou = false;

  for (int i = 0; i < NICHOS; i++) {
    bool l = lerSensor(i);
    if (l != nichos[i].ultimaLeitura) {
      nichos[i].ultimaLeitura = l;
      nichos[i].mudouEm = agora;
    } else if (l != nichos[i].temProduto && agora - nichos[i].mudouEm >= ESTAVEL_MS) {
      nichos[i].temProduto = l;
      mudou = true;
      if (!l && nichos[i].coleta) {
        nichos[i].coleta = false;  // o item do pedido saiu do nicho: coleta feita
        Serial.printf("EVENTO %s vazio (coleta feita: o item do pedido saiu)\n", NOMES[i]);
      } else {
        Serial.printf("EVENTO %s %s\n", NOMES[i], l ? "com produto" : "vazio");
      }
    }
  }
  if (mudou) atualizarLeds();

  static String linha;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (linha.length() > 0) tratarComando(linha);
      linha = "";
    } else {
      linha += c;
    }
  }
}

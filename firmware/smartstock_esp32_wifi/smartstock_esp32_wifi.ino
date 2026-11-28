// SmartStock | Firmware do ESP32, versão 2 (Wi-Fi + servidor)
// Placa: "ESP32 Dev Module" | Monitor Serial: 115200, com "New Line" ligado
// Biblioteca: "Adafruit NeoPixel"
//
// Antes de gravar, preencha as redes Wi-Fi no arquivo segredos.h (mesma pasta): até duas,
// por exemplo a de casa e o hotspot do iPhone. O ESP32 entra na que estiver por perto.
// O segredos.h não vai para o GitHub. No iPhone, ligue "Maximizar Compatibilidade" no Acesso Pessoal:
// o ESP32 só enxerga Wi-Fi de 2,4 GHz.
//
// Cores dos LEDs (regra do grupo, 2026-11-27), na ordem de prioridade:
//   VERMELHO = o sensor não vê nada: nicho sem estoque. O ESP32 decide sozinho, mesmo sem internet.
//   VERDE    = coleta pendente (vem do servidor). Apaga quando o sensor vê o item sair.
//   AZUL     = estoque no mínimo (vem do servidor).
//   apagado  = nicho com produto e acima do mínimo.
//
// A cada meio segundo o ESP32 manda ao servidor os sensores e o que cada LED mostra, e recebe
// de volta quais nichos têm coleta e quais estão no mínimo (GET /api/esp32, ver src/iot/device.ts).

#include <Adafruit_NeoPixel.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiMulti.h>
#include "segredos.h"

const int NICHOS = 9;
const char* NOMES[NICHOS] = {"A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"};

// Montagem real do grupo. Visto de frente, o A1 fica em cima à direita.
const int PINOS_SENSOR[NICHOS] = {27, 18, 19, 25, 26, 32, 33, 21, 22};
const int PINO_LEDS = 23;   // DI do LED A1; os outros vêm em corrente: A1 = LED 0 ... C3 = LED 8
const uint8_t BRILHO = 255;  // 0 a 255 (máximo). Cada nicho acende uma cor pura, ~20 mA por LED: cabe na USB

// HW-201: a saída vai para LOW quando há algo na frente dele.
const bool DETECTA_EM_LOW = true;
// A leitura precisa ficar igual por este tempo para valer. Evita piscar quando uma mão passa.
const unsigned long ESTAVEL_MS = 800;
// De quanto em quanto tempo conversa com o servidor.
const unsigned long SYNC_MS = 500;
// Sem resposta do servidor por este tempo, apaga verdes e azuis (podem estar velhos).
const unsigned long SEM_SERVIDOR_MS = 20000;

Adafruit_NeoPixel leds(NICHOS, PINO_LEDS, NEO_GRB + NEO_KHZ800);
WiFiClientSecure cliente;
HTTPClient http;
WiFiMulti redes;

struct Nicho {
  bool temProduto;
  bool ultimaLeitura;
  unsigned long mudouEm;
  bool coleta;  // verde, vem do servidor
  bool minimo;  // azul, vem do servidor
};
Nicho nichos[NICHOS];

uint32_t VERDE, VERMELHO, AZUL, BRANCO;
unsigned long ultimoSync = 0;
unsigned long ultimaResposta = 0;
unsigned long ultimaTentativaWifi = 0;
bool sincronizarJa = true;
int falhasSeguidas = 0;

bool lerSensor(int i) {
  bool baixo = digitalRead(PINOS_SENSOR[i]) == LOW;
  return DETECTA_EM_LOW ? baixo : !baixo;
}

// Mesma regra do servidor (src/iot/device.ts): vermelho > verde > azul.
char letraDaCor(const Nicho& n) {
  if (!n.temProduto) return 'r';
  if (n.coleta) return 'v';
  if (n.minimo) return 'a';
  return '0';
}

uint32_t corDaLetra(char letra) {
  if (letra == 'r') return VERMELHO;
  if (letra == 'v') return VERDE;
  if (letra == 'a') return AZUL;
  return 0;
}

const char* nomeDaLetra(char letra) {
  if (letra == 'r') return "vermelho (sem estoque)";
  if (letra == 'v') return "verde (coleta)";
  if (letra == 'a') return "azul (estoque minimo)";
  return "apagado";
}

void atualizarLeds() {
  for (int i = 0; i < NICHOS; i++) leds.setPixelColor(i, corDaLetra(letraDaCor(nichos[i])));
  leds.show();
}

void mostrarEstado() {
  Serial.printf("Wi-Fi: %s", WiFi.status() == WL_CONNECTED ? "conectado" : "desconectado");
  if (WiFi.status() == WL_CONNECTED) Serial.printf(" (%s, %d dBm)", WiFi.localIP().toString().c_str(), WiFi.RSSI());
  Serial.printf(" | servidor: %s\n", ultimaResposta && millis() - ultimaResposta < 3000 ? "respondendo" : "sem resposta");
  Serial.println("Nicho  Sensor        LED");
  for (int i = 0; i < NICHOS; i++) {
    Serial.printf("%-6s %-13s %s\n", NOMES[i], nichos[i].temProduto ? "com produto" : "vazio", nomeDaLetra(letraDaCor(nichos[i])));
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

void conectarWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (ultimaTentativaWifi && millis() - ultimaTentativaWifi < 5000) return;
  ultimaTentativaWifi = millis();
  Serial.println("Procurando o Wi-Fi...");
  // Tenta as redes do segredos.h e entra na de sinal mais forte que estiver por perto.
  if (redes.run(8000) == WL_CONNECTED) {
    Serial.printf("Wi-Fi conectado em \"%s\": %s (%d dBm)\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str(), WiFi.RSSI());
    sincronizarJa = true;
  } else {
    Serial.println("Nenhuma rede do segredos.h por perto. No iPhone, ligue Maximizar Compatibilidade.");
  }
}

/** Uma conversa com o servidor: manda sensores e LEDs, recebe coleta e mínimo. */
void sincronizar() {
  String s, l;
  for (int i = 0; i < NICHOS; i++) {
    s += nichos[i].temProduto ? '1' : '0';
    l += letraDaCor(nichos[i]);
  }
  String url = String(SERVIDOR_URL) + "/api/esp32?t=" + DEVICE_TOKEN + "&s=" + s + "&l=" + l +
               "&rssi=" + WiFi.RSSI() + "&up=" + (millis() / 1000) + "&heap=" + (ESP.getFreeHeap() / 1024);

  if (!http.begin(cliente, url)) {
    Serial.println("Servidor: endereco invalido. Confira SERVIDOR_URL no segredos.h");
    return;
  }
  int codigo = http.GET();
  if (codigo == 200) {
    String resposta = http.getString();
    int virgula = resposta.indexOf(',');
    if (virgula == NICHOS && (int)resposta.length() >= 2 * NICHOS + 1) {
      for (int i = 0; i < NICHOS; i++) {
        nichos[i].coleta = resposta[i] == '1';
        nichos[i].minimo = resposta[virgula + 1 + i] == '1';
      }
      if (falhasSeguidas > 0 || ultimaResposta == 0) Serial.println("Servidor: conectado");
      falhasSeguidas = 0;
      ultimaResposta = millis();
      atualizarLeds();
    }
  } else {
    falhasSeguidas++;
    if (falhasSeguidas == 1 || falhasSeguidas % 20 == 0) {
      if (codigo == 401) Serial.println("Servidor recusou a chave: confira DEVICE_TOKEN no segredos.h e no Railway");
      else Serial.printf("Servidor nao respondeu (codigo %d). Tentando de novo...\n", codigo);
    }
  }
  http.end();
}

void tratarComando(String linha) {
  linha.trim();
  linha.toLowerCase();
  if (linha == "estado") mostrarEstado();
  else if (linha == "teste") testeLeds();
  else if (linha.length() > 0) Serial.println("Comandos: estado | teste");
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

  for (int i = 0; i < NICHOS; i++) pinMode(PINOS_SENSOR[i], INPUT_PULLUP);
  delay(100);
  for (int i = 0; i < NICHOS; i++) {
    bool l = lerSensor(i);
    nichos[i] = {l, l, millis(), false, false};
  }

  Serial.println();
  Serial.println("SmartStock ESP32 v2 (Wi-Fi + servidor)");
  Serial.println("Comandos: estado | teste");
  atualizarLeds();

  cliente.setInsecure();  // trabalho acadêmico: não confere o certificado do servidor
  http.setReuse(true);    // mantém a conexão aberta entre uma sincronização e outra
  http.setTimeout(4000);
  WiFi.mode(WIFI_STA);
  redes.addAP(WIFI_NOME, WIFI_SENHA);
  if (strlen(WIFI2_NOME) > 0) redes.addAP(WIFI2_NOME, WIFI2_SENHA);
  conectarWifi();
}

void loop() {
  unsigned long agora = millis();

  // Sensores: o vermelho funciona mesmo sem internet.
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
        nichos[i].coleta = false;  // o item do pedido saiu do nicho; o servidor confirma na próxima conversa
        Serial.printf("EVENTO %s vazio (item da coleta saiu)\n", NOMES[i]);
      } else {
        Serial.printf("EVENTO %s %s\n", NOMES[i], l ? "com produto" : "vazio");
      }
    }
  }
  if (mudou) {
    atualizarLeds();
    sincronizarJa = true;
  }

  // Muito tempo sem servidor: verdes e azuis podem estar velhos.
  if (ultimaResposta && agora - ultimaResposta > SEM_SERVIDOR_MS) {
    bool tinha = false;
    for (int i = 0; i < NICHOS; i++) {
      tinha = tinha || nichos[i].coleta || nichos[i].minimo;
      nichos[i].coleta = false;
      nichos[i].minimo = false;
    }
    if (tinha) {
      Serial.println("Sem servidor ha 20 s: apaguei verdes e azuis ate ele voltar");
      atualizarLeds();
    }
  }

  // Wi-Fi e servidor.
  if (WiFi.status() != WL_CONNECTED) {
    conectarWifi();
  } else if (sincronizarJa || agora - ultimoSync >= SYNC_MS) {
    sincronizarJa = false;
    ultimoSync = agora;
    sincronizar();
  }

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

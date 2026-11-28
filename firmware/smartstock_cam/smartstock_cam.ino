// SmartStock | Firmware da ESP32-CAM
// Placa: "AI Thinker ESP32-CAM" (Partition Scheme: Huge APP) | Monitor Serial: 115200
//
// A câmera só tira fotos. Quem lê o QR é a página camera/leitor-qr.html, aberta no notebook,
// que pede uma foto atrás da outra em http://<ip da câmera>/capture.
// Para ninguém precisar descobrir o IP, a câmera avisa o servidor a cada 15 s
// (GET /api/camera/ping) e a página pergunta o IP para o servidor.
//
// Antes de gravar, o segredos.h desta pasta precisa ter as mesmas redes Wi-Fi do ESP32
// (é uma cópia do firmware/smartstock_esp32_wifi/segredos.h). Ele não vai para o GitHub.

#include "esp_camera.h"
#include <ArduinoOTA.h>
#include <Preferences.h>
#include <esp_wifi.h>
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include "segredos.h"

// O que a busca encontrou de cada rede do segredos.h: canal e endereço (BSSID) do roteador.
struct RedeAchada {
  bool achou;
  int canal;
  int rssi;
  uint8_t bssid[6];
};

// Pinos da AI Thinker ESP32-CAM (os mesmos do exemplo CameraWebServer).
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22
const int LED_FLASH = 4;    // o LED forte da frente: fica apagado
const int LED_STATUS = 33;  // o LED vermelho pequeno de trás: aceso = Wi-Fi conectado (liga em LOW)

// Nome na rede: dá para abrir http://smartstock-cam.local no notebook (quando a rede deixa).
const char* NOME_NA_REDE = "smartstock-cam";
// Ajustes da imagem. Mudam pela rede (http://IP/ajuste) e ficam guardados na memória da câmera.
// Padrão: imagem um pouco mais escura e com mais contraste, para a tela do celular não "estourar" de branco.
struct Ajustes {
  int exposicao = -1;  // -2 (mais escura) a 2 (mais clara)
  int contraste = 2;   // -2 a 2
  int brilho = 0;      // -2 a 2
  int qualidade = 18;  // 8 (melhor e mais pesada) a 40 (pior e mais leve)
  String tamanho = "VGA";
} ajustes;
Preferences memoria;
const unsigned long AVISO_MS = 15000;

WebServer servidor(80);
// Hora (millis) do último aviso aceito pelo servidor. Se o aviso travar, o loop() reinicia a câmera.
volatile unsigned long ultimoAvisoOk = 0;
const unsigned long AVISO_TRAVADO_MS = 180000;  // 3 minutos sem conseguir avisar
bool cameraOk = false;
unsigned long fotos = 0;

bool iniciarCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_SVGA;  // reserva memória para o maior tamanho; o aplicarAjustes() escolhe o real
  config.jpeg_quality = ajustes.qualidade;
  config.fb_count = 2;
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.grab_mode = CAMERA_GRAB_LATEST;  // sempre a foto mais nova, não uma guardada

  if (!psramFound()) {
    config.fb_count = 1;
    config.fb_location = CAMERA_FB_IN_DRAM;
  }

  esp_err_t erro = esp_camera_init(&config);
  if (erro != ESP_OK) {
    Serial.printf("Camera nao iniciou (erro 0x%x). Confira o cabo flat da camera e a placa escolhida.\n", erro);
    return false;
  }
  sensor_t* s = esp_camera_sensor_get();
  Serial.printf("Camera iniciada: sensor PID 0x%x (OV5640 = 0x5640)\n", s->id.PID);
  return true;
}

bool tamanhoValido(const String& nome, framesize_t& tamanho) {
  if (nome == "QVGA") tamanho = FRAMESIZE_QVGA;       // 320x240
  else if (nome == "HVGA") tamanho = FRAMESIZE_HVGA;  // 480x320
  else if (nome == "VGA") tamanho = FRAMESIZE_VGA;    // 640x480
  else if (nome == "SVGA") tamanho = FRAMESIZE_SVGA;  // 800x600
  else return false;
  return true;
}

void aplicarAjustes() {
  if (!cameraOk) return;
  sensor_t* s = esp_camera_sensor_get();
  framesize_t tamanho;
  if (!tamanhoValido(ajustes.tamanho, tamanho)) tamanho = FRAMESIZE_VGA;
  s->set_framesize(s, tamanho);
  s->set_quality(s, ajustes.qualidade);
  s->set_ae_level(s, ajustes.exposicao);
  s->set_contrast(s, ajustes.contraste);
  s->set_brightness(s, ajustes.brilho);
}

void lerAjustesGuardados() {
  memoria.begin("camera", true);
  ajustes.exposicao = memoria.getInt("exposicao", ajustes.exposicao);
  ajustes.contraste = memoria.getInt("contraste", ajustes.contraste);
  ajustes.brilho = memoria.getInt("brilho", ajustes.brilho);
  ajustes.qualidade = memoria.getInt("qualidade", ajustes.qualidade);
  ajustes.tamanho = memoria.getString("tamanho", ajustes.tamanho);
  memoria.end();
}

void guardarAjustes() {
  memoria.begin("camera", false);
  memoria.putInt("exposicao", ajustes.exposicao);
  memoria.putInt("contraste", ajustes.contraste);
  memoria.putInt("brilho", ajustes.brilho);
  memoria.putInt("qualidade", ajustes.qualidade);
  memoria.putString("tamanho", ajustes.tamanho);
  memoria.end();
}

String ajustesJson() {
  return "{\"ok\":true,\"exposicao\":" + String(ajustes.exposicao) + ",\"contraste\":" + String(ajustes.contraste) +
         ",\"brilho\":" + String(ajustes.brilho) + ",\"qualidade\":" + String(ajustes.qualidade) + ",\"tamanho\":\"" +
         ajustes.tamanho + "\"}";
}

// Libera a página aberta no notebook (arquivo local) a ler as fotos.
void cabecalhosLiberados() {
  servidor.sendHeader("Access-Control-Allow-Origin", "*");
  servidor.sendHeader("Access-Control-Allow-Private-Network", "true");
}

void paginaInicial() {
  String html =
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
      "<title>SmartStock camera</title><body style='font-family:system-ui;margin:16px'>"
      "<h1>SmartStock: camera</h1><p>IP: " + WiFi.localIP().toString() + " &middot; sinal " + String(WiFi.RSSI()) +
      " dBm &middot; " + String(fotos) + " fotos tiradas</p>"
      "<p>A leitura do QR fica na pagina camera/leitor-qr.html, no notebook. Esta tela so mostra uma foto de teste.</p>"
      "<img src='/capture' style='max-width:100%;background:#222' alt='Foto da camera'>";
  servidor.send(200, "text/html; charset=utf-8", html);
}

void tirarFoto() {
  if (!cameraOk) {
    cabecalhosLiberados();
    servidor.send(503, "text/plain", "camera nao iniciou");
    return;
  }
  camera_fb_t* foto = esp_camera_fb_get();
  if (!foto) {
    cabecalhosLiberados();
    servidor.send(503, "text/plain", "falhou ao tirar a foto");
    return;
  }
  fotos++;
  // Sem isto, a rede segura cada pedacinho da foto esperando confirmação (algoritmo de Nagle)
  // e uma foto de 25 KB demorava de 4 a 7 segundos.
  servidor.client().setNoDelay(true);
  cabecalhosLiberados();
  servidor.sendHeader("Cache-Control", "no-store");
  servidor.setContentLength(foto->len);
  servidor.send(200, "image/jpeg", "");
  servidor.client().write(foto->buf, foto->len);
  esp_camera_fb_return(foto);
}

// GET /ajuste mostra os ajustes; GET /ajuste?exposicao=-2&contraste=1&tamanho=QVGA&qualidade=15 muda e guarda.
bool lerNumero(const char* nome, int minimo, int maximo, int& destino, String& erro) {
  if (!servidor.hasArg(nome)) return true;
  int valor = servidor.arg(nome).toInt();
  if (valor < minimo || valor > maximo) {
    erro = String(nome) + " fora da faixa";
    return false;
  }
  destino = valor;
  return true;
}

void paginaAjuste() {
  cabecalhosLiberados();
  servidor.sendHeader("Cache-Control", "no-store");
  String erro;
  Ajustes novo = ajustes;
  bool ok = lerNumero("exposicao", -2, 2, novo.exposicao, erro) && lerNumero("contraste", -2, 2, novo.contraste, erro) &&
            lerNumero("brilho", -2, 2, novo.brilho, erro) && lerNumero("qualidade", 8, 40, novo.qualidade, erro);
  if (ok && servidor.hasArg("tamanho")) {
    framesize_t t;
    String nome = servidor.arg("tamanho");
    nome.toUpperCase();
    if (tamanhoValido(nome, t)) novo.tamanho = nome;
    else {
      erro = "tamanho deve ser QVGA, HVGA, VGA ou SVGA";
      ok = false;
    }
  }
  if (!ok) {
    servidor.send(400, "application/json", "{\"ok\":false,\"erro\":\"" + erro + "\"}");
    return;
  }
  if (servidor.args() > 0) {
    ajustes = novo;
    aplicarAjustes();
    guardarAjustes();
    Serial.printf("Ajustes: exposicao %d, contraste %d, brilho %d, qualidade %d, tamanho %s\n", ajustes.exposicao,
                  ajustes.contraste, ajustes.brilho, ajustes.qualidade, ajustes.tamanho.c_str());
  }
  servidor.send(200, "application/json", ajustesJson());
}

void responderPreflight() {
  cabecalhosLiberados();
  servidor.sendHeader("Access-Control-Allow-Methods", "GET");
  servidor.send(204);
}

// Roda em paralelo (no outro núcleo), para o aviso HTTPS não atrasar as fotos.
void tarefaAviso(void*) {
  for (;;) {
    if (WiFi.status() == WL_CONNECTED) {
      WiFiClientSecure cliente;
      cliente.setInsecure();  // trabalho acadêmico: não confere o certificado do servidor
      cliente.setHandshakeTimeout(15);  // segundos: com sinal fraco, o aviso chegou a travar aqui
      HTTPClient http;
      http.setConnectTimeout(8000);
      http.setTimeout(8000);
      String url = String(SERVIDOR_URL) + "/api/camera/ping?t=" + DEVICE_TOKEN + "&ip=" + WiFi.localIP().toString() +
                   "&rssi=" + WiFi.RSSI();
      if (http.begin(cliente, url)) {
        int codigo = http.GET();
        if (codigo == 200) {
          ultimoAvisoOk = millis();
          Serial.println("Servidor avisado do IP");
        }
        else if (codigo == 401) Serial.println("Servidor recusou a chave: confira DEVICE_TOKEN no segredos.h");
        else Serial.printf("Servidor nao respondeu ao aviso (codigo %d)\n", codigo);
        http.end();
      }
    }
    vTaskDelay(pdMS_TO_TICKS(AVISO_MS));
  }
}

const char* motivoWifi(wl_status_t s) {
  if (s == WL_NO_SSID_AVAIL) return "rede nao encontrada";
  if (s == WL_CONNECT_FAILED) return "senha recusada";
  if (s == WL_CONNECTION_LOST) return "conexao perdida";
  if (s == WL_DISCONNECTED) return "sem resposta da rede";
  return "nao conectou";
}

// Último motivo de desconexão informado pelo Wi-Fi (código do ESP-IDF), para o diagnóstico.
volatile int ultimoMotivo = 0;

// Busca passiva e demorada (400 ms por canal). A busca rápida que o WiFi.begin() faz sozinho
// não enxergava o roteador de casa (sinal fraco), embora ele estivesse lá.
void procurarRedes(RedeAchada& r1, RedeAchada& r2) {
  r1.achou = r2.achou = false;
  WiFi.disconnect();
  delay(100);
  int n = WiFi.scanNetworks(false, true, true, 400);
  for (int i = 0; i < n; i++) {
    String nome = WiFi.SSID(i);
    RedeAchada* alvo = nullptr;
    if (strlen(WIFI_NOME) > 0 && nome == WIFI_NOME) alvo = &r1;
    else if (strlen(WIFI2_NOME) > 0 && nome == WIFI2_NOME) alvo = &r2;
    if (!alvo || (alvo->achou && alvo->rssi >= WiFi.RSSI(i))) continue;
    alvo->achou = true;
    alvo->canal = WiFi.channel(i);
    alvo->rssi = WiFi.RSSI(i);
    memcpy(alvo->bssid, WiFi.BSSID(i), 6);
  }
  if (!r1.achou && !r2.achou) {
    Serial.printf("Nenhuma rede do segredos.h apareceu na busca. A camera enxerga %d redes:", n);
    for (int i = 0; i < n; i++) Serial.printf(" [canal %d, %d dBm]", WiFi.channel(i), WiFi.RSSI(i));
    Serial.println();
  }
  WiFi.scanDelete();
}

// Conecta numa rede. Com o canal e o endereço do roteador, vai direto nele, sem nova busca.
bool tentarRede(int numero, const char* nome, const char* senha, const RedeAchada& rede) {
  if (strlen(nome) == 0) return false;
  WiFi.disconnect();
  delay(100);
  ultimoMotivo = 0;
  if (rede.achou) {
    Serial.printf("Rede %d encontrada (canal %d, %d dBm). Conectando...\n", numero, rede.canal, rede.rssi);
    WiFi.begin(nome, senha, rede.canal, rede.bssid);
  } else {
    WiFi.begin(nome, senha);
  }
  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000) delay(250);
  if (WiFi.status() == WL_CONNECTED) return true;
  Serial.printf("Rede %d: %s (codigo %d)\n", numero, motivoWifi(WiFi.status()), ultimoMotivo);
  return false;
}

void conectarWifi() {
  Serial.println("Procurando o Wi-Fi...");
  while (true) {
    RedeAchada r1, r2;
    procurarRedes(r1, r2);
    // Primeiro as redes que apareceram na busca; se nenhuma apareceu, tenta mesmo assim.
    bool conectou = (r1.achou && tentarRede(1, WIFI_NOME, WIFI_SENHA, r1)) ||
                    (r2.achou && tentarRede(2, WIFI2_NOME, WIFI2_SENHA, r2)) ||
                    (!r1.achou && !r2.achou &&
                     (tentarRede(1, WIFI_NOME, WIFI_SENHA, r1) || tentarRede(2, WIFI2_NOME, WIFI2_SENHA, r2)));
    if (conectou) break;
    Serial.println("Nenhuma rede do segredos.h conectou. No iPhone, ligue Maximizar Compatibilidade. Tentando de novo...");
  }
  // Economia de energia desligada depois de conectar: com ela ligada, o roteador entrega os pacotes
  // em lotes e cada foto levava de 4 a 7 segundos.
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
  ultimoAvisoOk = millis();  // conta os 3 minutos a partir da conexão
  digitalWrite(LED_STATUS, LOW);
  Serial.printf("Wi-Fi conectado em \"%s\" (%d dBm)\n", WiFi.SSID().c_str(), WiFi.RSSI());
  Serial.printf("Camera pronta em http://%s  (ou http://%s.local)\n", WiFi.localIP().toString().c_str(), NOME_NA_REDE);
  MDNS.end();
  if (MDNS.begin(NOME_NA_REDE)) MDNS.addService("http", "tcp", 80);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_FLASH, OUTPUT);
  digitalWrite(LED_FLASH, LOW);
  pinMode(LED_STATUS, OUTPUT);
  digitalWrite(LED_STATUS, HIGH);
  Serial.println();
  Serial.println("SmartStock ESP32-CAM");

  lerAjustesGuardados();
  cameraOk = iniciarCamera();
  aplicarAjustes();

  WiFi.persistent(false);  // não guarda a rede na memória: quem decide a rede é o segredos.h
  WiFi.mode(WIFI_STA);
  // Brasil: canais 1 a 13. Sem isto, o ESP32 só procura do 1 ao 11 e não acha roteador nos canais 12 e 13.
  esp_wifi_set_country_code("BR", true);
  WiFi.setAutoReconnect(false);  // a reconexão é feita no loop(), tentando as duas redes
  WiFi.setMinSecurity(WIFI_AUTH_OPEN);  // aceita roteador com segurança antiga (WPA) também
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) { ultimoMotivo = info.wifi_sta_disconnected.reason; },
               ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  conectarWifi();

  servidor.on("/", HTTP_GET, paginaInicial);
  servidor.on("/capture", HTTP_GET, tirarFoto);
  servidor.on("/capture", HTTP_OPTIONS, responderPreflight);
  servidor.on("/ajuste", HTTP_GET, paginaAjuste);
  servidor.on("/ajuste", HTTP_OPTIONS, responderPreflight);

  // Atualização do programa pelo Wi-Fi (espota, porta 3232), protegida pela mesma chave do servidor.
  ArduinoOTA.setHostname(NOME_NA_REDE);
  ArduinoOTA.setPassword(DEVICE_TOKEN);
  ArduinoOTA.setMdnsEnabled(false);  // o mDNS já é cuidado pelo conectarWifi()
  ArduinoOTA.onStart([]() { Serial.println("Atualizando o programa pelo Wi-Fi..."); });
  ArduinoOTA.onEnd([]() { Serial.println("Atualizacao recebida. Reiniciando."); });
  ArduinoOTA.onError([](ota_error_t e) { Serial.printf("Atualizacao falhou (erro %u)\n", e); });
  ArduinoOTA.begin();
  servidor.begin();

  xTaskCreatePinnedToCore(tarefaAviso, "aviso", 10240, nullptr, 1, nullptr, 0);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    digitalWrite(LED_STATUS, HIGH);
    Serial.println("Wi-Fi caiu.");
    conectarWifi();
  }
  // Já aconteceu: com o sinal fraco, o aviso ao servidor travou e o painel ficou sem saber da câmera.
  if (WiFi.status() == WL_CONNECTED && millis() - ultimoAvisoOk > AVISO_TRAVADO_MS) {
    Serial.println("Faz 3 minutos que o servidor nao recebe o aviso. Reiniciando a camera...");
    delay(200);
    ESP.restart();
  }
  servidor.handleClient();
  ArduinoOTA.handle();
  delay(2);
}

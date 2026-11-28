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
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiMulti.h>
#include "segredos.h"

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
// VGA (640x480) basta para ler uma etiqueta a 15-30 cm e deixa cada foto leve.
const framesize_t TAMANHO_FOTO = FRAMESIZE_VGA;
const int QUALIDADE_JPEG = 12;  // 10 = melhor e mais pesada; 20 = pior e mais leve
const unsigned long AVISO_MS = 15000;

WebServer servidor(80);
WiFiMulti redes;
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
  config.frame_size = TAMANHO_FOTO;
  config.jpeg_quality = QUALIDADE_JPEG;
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
  cabecalhosLiberados();
  servidor.sendHeader("Cache-Control", "no-store");
  servidor.setContentLength(foto->len);
  servidor.send(200, "image/jpeg", "");
  servidor.client().write(foto->buf, foto->len);
  esp_camera_fb_return(foto);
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
      HTTPClient http;
      http.setTimeout(6000);
      String url = String(SERVIDOR_URL) + "/api/camera/ping?t=" + DEVICE_TOKEN + "&ip=" + WiFi.localIP().toString() +
                   "&rssi=" + WiFi.RSSI();
      if (http.begin(cliente, url)) {
        int codigo = http.GET();
        if (codigo == 200) Serial.println("Servidor avisado do IP");
        else if (codigo == 401) Serial.println("Servidor recusou a chave: confira DEVICE_TOKEN no segredos.h");
        else Serial.printf("Servidor nao respondeu ao aviso (codigo %d)\n", codigo);
        http.end();
      }
    }
    vTaskDelay(pdMS_TO_TICKS(AVISO_MS));
  }
}

void conectarWifi() {
  Serial.println("Procurando o Wi-Fi...");
  while (redes.run(10000) != WL_CONNECTED) {
    Serial.println("Nenhuma rede do segredos.h por perto. No iPhone, ligue Maximizar Compatibilidade. Tentando de novo...");
  }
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

  cameraOk = iniciarCamera();

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // responde mais rápido
  redes.addAP(WIFI_NOME, WIFI_SENHA);
  if (strlen(WIFI2_NOME) > 0) redes.addAP(WIFI2_NOME, WIFI2_SENHA);
  conectarWifi();

  servidor.on("/", HTTP_GET, paginaInicial);
  servidor.on("/capture", HTTP_GET, tirarFoto);
  servidor.on("/capture", HTTP_OPTIONS, responderPreflight);
  servidor.begin();

  xTaskCreatePinnedToCore(tarefaAviso, "aviso", 10240, nullptr, 1, nullptr, 0);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    digitalWrite(LED_STATUS, HIGH);
    Serial.println("Wi-Fi caiu.");
    conectarWifi();
  }
  servidor.handleClient();
  delay(2);
}

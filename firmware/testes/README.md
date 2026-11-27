# Testes do hardware

Sketches para conferir se as placas e a fiação funcionam, **antes** do firmware de verdade. Nenhum deles fala com o site.

Faça na ordem. Cada teste parte do anterior funcionando.

| # | Sketch | O que liga | Confirma |
|---|---|---|---|
| 1 | `teste1_placa` | Só o USB | Placa, driver, upload e serial |
| 2 | `teste2_wifi` | Só o USB | ESP32 entra no hotspot e o notebook alcança o IP |
| 3 | `teste3_leds` | 9 LEDs (1 por nicho) no GPIO 23, 5V do ESP32 | Cada LED, ordem dos nichos e cores |
| 4 | `teste4_sensores` | 9 sensores IR (+ fita, opcional) | Cada sensor no nicho certo |
| 5 | Exemplo `CameraWebServer` | ESP32-CAM | Câmera e Wi-Fi da CAM |
| 6 | `teste5_qrcode.html` (abre no navegador) | ESP32-CAM com o `CameraWebServer` | Gera as etiquetas QR dos 9 nichos e lê o código pelas fotos da câmera |

**Teste 6:** a CAM continua com o `CameraWebServer`. A página pega fotos em `http://<ip-da-cam>/capture`, lê o QR code com a biblioteca jsQR e mostra o sinal (código em destaque, bipe e histórico). Precisa de internet para abrir (bibliotecas vêm do jsDelivr). Na página da câmera, deixe a resolução em VGA e a qualidade entre 10 e 15, e feche a aba do vídeo antes de começar. A leitura roda no notebook porque a biblioteca de leitura na própria ESP32 (ESP32QRCodeReader) só foi testada com a câmera OV2640 e não acompanha as versões novas do pacote esp32.

## Preparar o computador (uma vez)

1. Instale a [Arduino IDE 2](https://www.arduino.cc/en/software).
2. **Arquivo > Preferências > URLs adicionais**: `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. **Ferramentas > Placa > Gerenciador de placas**: instale **esp32**, da Espressif Systems.
4. **Gerenciador de bibliotecas**: instale **Adafruit NeoPixel** (testes 3 e 4).

## ESP32 (testes 1 a 4)

1. Ligue o ESP32 no USB. Use um cabo **de dados**: muitos cabos de celular só carregam.
2. No Gerenciador de Dispositivos do Windows, em **Portas (COM e LPT)**, deve aparecer uma porta com número de COM, com nome como `USB-Enhanced-SERIAL CH9102`, `USB-SERIAL CH340` ou `Silicon Labs CP210x`. Conecte **uma placa por vez** e desconecte e conecte para ver qual item some e volta (portas como "Intel Active Management Technology" são do próprio PC). Com as duas placas ligadas, deve haver uma porta para cada. Se nada aparecer, troque o cabo. Se aparecer com aviso amarelo, falta o driver (CH9102 e CH340: site da WCH; CP210x: Silicon Labs).
3. Na IDE: **Placa** = `ESP32 Dev Module`, **Porta** = a COM do passo 2.
4. Abra o sketch, clique em **Carregar** e abra o **Monitor Serial** em **115200**.
5. Se o upload travar em `Connecting....`, segure o botão **BOOT** da placa até começar a gravar.

**Montagem:** siga o desenho `ligacao-completa.png` (e `ligacao-leds-cabo-de-rede.png` para soldar os LEDs) e monte com o USB desligado. Tudo é alimentado pelo USB do ESP32: sensores IR no **3V3** (nunca em 5V), LEDs no **5V** (pino U5). São 9 LEDs, 1 por nicho, ligados em corrente no GPIO 23. Sensores: A1=27, A2=18, A3=19, B1=25, B2=26, B3=32, C1=33, C2=21, C3=22 (montagem real do grupo; os desenhos `ligacao-*.png` ainda mostram os pinos antigos). A fonte externa não é usada; se um dia voltar, não a ligue no 5V do ESP32 com o USB conectado.

## ESP32-CAM (teste 5)

A ESP32-CAM não tem USB. Precisa da base **ESP32-CAM-MB** (encaixa por baixo e tem micro-USB) ou de um adaptador USB-TTL.

A câmera do grupo é a **OV5640**. O exemplo da Espressif a reconhece sozinho, sem mudar nada. Antes de ligar, tire a película vermelha da lente e confira se a fita laranja está encaixada até o fim no conector, com a trava fechada.

1. **Placa** = `AI Thinker ESP32-CAM`, **Porta** = a COM da base.
2. **Arquivo > Exemplos > ESP32 > Camera > CameraWebServer**. Salve uma cópia.
3. Deixe ativo só `#define CAMERA_MODEL_AI_THINKER` e comente os outros modelos (no começo do `.ino` ou na aba `board_config.h`, depende da versão).
4. Preencha `ssid` e `password` com o hotspot. Não faça commit com a senha.
5. Carregue. Se travar em `Connecting....`, segure o botão **IO0** da base e aperte **RST** na CAM.
6. Monitor Serial em 115200 e aperte **RST**. Deve aparecer `Camera Ready! Use 'http://192.168.x.x' to connect`.
7. Com o notebook no **mesmo hotspot**, abra esse endereço e clique em **Start Stream**.

Com adaptador USB-TTL: 5V→5V, GND→GND, TX→U0R, RX→U0T, e um fio do **IO0 ao GND** só durante o upload. Depois tire o fio e aperte RST.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Nenhuma COM nova aparece | Cabo só de carga ou falta o driver CP210x/CH340 |
| Base da CAM com LED vermelho aceso, mas sem COM | A luz só mostra energia. A COM vem do chip da base, não da câmera: teste o cabo que funcionou no ESP32, depois o driver CH340, e por último desconfie da base |
| `Failed to connect to ESP32` | Segure BOOT (ESP32) ou IO0 (CAM) durante o upload |
| Monitor Serial com caracteres estranhos | Velocidade diferente de 115200 |
| Hotspot não aparece na lista do teste 2 | Hotspot em 5 GHz. Mude para 2,4 GHz |
| `Brownout detector was triggered` | Alimentação fraca. Troque a porta USB ou o cabo |
| `Camera init failed` | Modelo errado no `#define` ou cabo flat da câmera mal encaixado |
| LED pisca errado ou só o 1º LED funciona | Fio de dados solto ou solda ruim entre dois LEDs (o problema está entre o último que acende e o seguinte). O resistor de 330 ohms ajuda |
| Sensor sempre "detectado" | Alcance alto demais (gire o trimpot) ou `DETECTA_EM_LOW` invertido |

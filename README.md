# SmartStock

Ecossistema de gestão e automação logística que simula um armazém inteligente da Indústria 4.0. Um e-commerce virtual fica sincronizado com uma prateleira física: cada compra acende o LED do nicho certo, e um sensor infravermelho confirma a retirada e dá baixa no estoque.

**Estado atual:** os dois sites estão prontos, com servidor e ESP32 **simulados** no navegador. Ainda não há backend nem hardware ligados.

## Como rodar

Requer Node 22.12 ou mais novo.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # testes das regras do armazém
npm run build    # checa os tipos e gera a versão final
```

### Loja (cliente)

Marketplace comum: o cliente nunca vê nada de prateleira, nicho ou LED.

| Rota | O que é |
|---|---|
| `/` | Página inicial: banners, ofertas, categorias, mais vendidos |
| `/busca` | Resultados com filtros na lateral (categoria, preço, avaliação, frete, oferta) |
| `/produto/:id` | Página do produto, com avaliações e relacionados |
| `/carrinho` | Carrinho |
| `/checkout` | Endereço, entrega e pagamento simulado (não pede dados de cartão) |
| `/pedidos` | Meus pedidos e acompanhamento, atualizado ao vivo |

### Painel do vendedor (modo escuro, sem login)

| Rota | O que é |
|---|---|
| `/admin` | Monitor IoT: estante 3x3 ao vivo, LED e sensor de cada nicho, pendentes, eventos |
| `/admin/vendas` | Itens vendidos, com o que já saiu do estoque, e pedidos |
| `/admin/estoque` | Entradas e saídas, alertas de estoque baixo, entrada manual ou pela ESP32-CAM |
| `/admin/produtos` | CRUD de produtos, com envio de foto |
| `/admin/nichos` | Qual produto está guardado em cada nicho |

## Roteiro da apresentação

1. Abra a loja e o painel em **janelas lado a lado**, no mesmo navegador. Em **Nichos**, confira se os produtos batem com o que está na maquete.
2. Na loja, compre um produto da seção **Ofertas do dia** ou **Mais vendidos**. Os 9 produtos dos nichos aparecem primeiro nas duas seções e na busca.
3. O nicho acende em **verde** no Monitor IoT e o pedido aparece em **Pendentes de separação**.
4. Clique no nicho aceso e em **Simular retirada (sensor IR)**. O LED apaga, o estoque baixa e o pedido conclui sozinho. A tela de acompanhamento do cliente muda para "Pronto para envio".
5. Em **Vendas**, mostre o item que saiu. Em **Estoque**, mostre a saída registrada.
6. Opcional: **Simular queda do ESP32**, fazer uma compra e **Religar o ESP32**. O LED só acende quando o dispositivo volta.
7. **Restaurar dados** volta tudo ao estado inicial entre um ensaio e outro.

**Atenção:** a loja tem 31 produtos e só 9 cabem na estante. Os outros 22 são vendidos normalmente, mas não acendem LED: aparecem como "Sem nicho" e são separados pelo botão **Separar**, no Monitor IoT.

## Regras do fluxo

- Uma compra só **reserva** o item. O estoque físico baixa na retirada, uma unidade por detecção do sensor.
- Um LED só conta como aceso depois da confirmação (`ack`) do dispositivo. Até lá, o painel mostra "sem confirmação".
- Com 2 unidades do mesmo item, o LED acende de novo após a primeira retirada, até a última.
- Sensor acionado com o LED apagado é registrado no log e não altera estoque nem pedido.
- O primeiro pedido acende em verde. Pedidos simultâneos recebem outra cor, e dois pedidos no mesmo nicho entram em fila.

## Como está organizado

```
Telas (src/shop, src/admin)
   │  ações e estado       src/client/warehouseClient.ts
   ▼
Servidor simulado          src/server/tabHost.ts  (uma aba por vez)
   │  regras do armazém    src/server/warehouse.ts
   ▼
LedTransport               src/iot/ledTransport.ts
   └─ simulado hoje        src/iot/simulatedTransport.ts
```

As duas separações existem para a troca pelo sistema real não mexer nas telas:

- `warehouse.ts` não depende do navegador: migra para o backend como está.
- `LedTransport` é o único caminho até o hardware. O MQTT (ou HTTP) entra como outra implementação dessa interface.

## Próximos passos para o hardware

1. Backend em Node (Fastify) rodando `warehouse.ts`, com HTTP para as ações, WebSocket para enviar o estado às telas e um banco de dados.
2. `createMqttTransport()` implementando `LedTransport`, ligado a um broker no notebook (Mosquitto).
3. Firmware do ESP32 seguindo o contrato abaixo. Leve o hotspot do celular para a apresentação: o Wi-Fi da faculdade pode bloquear a comunicação entre dispositivos.

### Contrato de mensagens

Comando enviado ao ESP32, no tópico `smartstock/leds/cmd`, já usado no código:

```json
{ "id": "cmd-12", "bin": "N4", "led": 3, "action": "on", "color": "verde", "rgb": [0, 255, 80], "orderId": "1042" }
```

`led` é a posição do LED na fita WS2812B: de 0 a 8, da esquerda para a direita e de cima para baixo, vendo a estante de frente. Se a fita for montada em zigue-zague, ajuste `ledIndex` em `seedBins()` (`src/domain/seed.ts`). Em `action: "off"`, `color` e `rgb` vêm `null`.

Eventos que o ESP32 devolve (`DeviceEvent` em `src/iot/ledTransport.ts`). Os nomes de tópico são uma proposta e ainda não estão no código:

| Tópico proposto | Conteúdo | Quando |
|---|---|---|
| `smartstock/leds/ack` | `{ "commandId": "cmd-12", "bin": "N4", "color": "verde" }` | Depois de aplicar o comando |
| `smartstock/sensor/pick` | `{ "bin": "N4" }` | Sensor IR detectou a retirada. **O ESP32 apaga o LED sozinho antes de enviar** |
| `smartstock/camera/read` | `{ "code": "CAS-CANECA" }` | ESP32-CAM leu um código (o SKU). Registra a entrada de 1 unidade |
| `smartstock/device/heartbeat` | `{ "rssi": -58, "uptimeS": 120, "freeHeapKb": 190 }` | A cada 2 s |
| `smartstock/device/status` | `online` ou `offline` | `offline` como Last Will do MQTT |

Quando o dispositivo volta, o sistema reenvia o estado de todos os LEDs, então o firmware não precisa guardá-lo. O firmware deve filtrar o ruído do sensor (debounce) para uma retirada não contar duas vezes.

## Limites atuais

- Loja e painel só se enxergam no **mesmo navegador do mesmo computador**. Ver a loja no celular e o painel no notebook exige o backend real.
- Quando a aba que roda o servidor sai, outra assume e o ESP32 simulado "reinicia": o tempo de ligado zera e os comandos são reenviados.
- Os dados ficam no `localStorage` do navegador. Todas as abas recebem o estado completo, inclusive endereços de outros pedidos. Com o backend real, a loja deve receber só o que é dela.
- Produtos, preços, avaliações, clientes e pedidos são fictícios.
- **Fotos:** vêm do projeto de testes [DummyJSON](https://dummyjson.com), que não publica uma licença formal. Servem para o trabalho acadêmico, não para um site comercial. Pelo painel, dá para enviar fotos dos itens reais da maquete.

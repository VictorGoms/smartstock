# Design do SmartStock

Decisões visuais a preservar. Os valores ficam em `src/index.css`.

## Loja (cliente)

Segue os padrões de marketplace que todo mundo já conhece, de propósito: busca no topo, filtros na lateral esquerda, cards com foto, preço e parcelas, caixa de compra na página do produto. O cliente não precisa aprender nada.

- **Nada de armazém na loja.** Nenhuma palavra ou indicação de prateleira, nicho, LED, sensor ou ESP32. O cliente vê só "Em separação" e "Pronto para envio".
- **Marca própria:** azul-marinho, com amarelo nas ações principais. Usamos os padrões de um marketplace, nunca a identidade de outra empresa.
- **Hierarquia de botões:** "Comprar agora" em amarelo, "Adicionar ao carrinho" em azul-marinho. Nos cards, o botão é só contornado, para não haver dezenas de botões fortes na tela.
- **Verde só para vantagem:** desconto, frete grátis e parcelas sem juros.
- **Preços** com centavos menores e elevados, como é costume no varejo online.
- **Fotos** com fundo transparente, sobre branco nos cards e sobre a cor nos banners.

## Painel do vendedor

A estante física é a primeira coisa na tela, em vez de uma fileira de números grandes, porque é ela que diferencia o produto.

- **O LED é o único elemento com brilho.** O brilho representa luz real. Botões, cards e textos não têm brilho.
- **Cor nunca sozinha.** Todo nicho aceso também mostra o número do pedido, e o estado do LED e do sensor também aparecem em texto.
- **Cores de LED só para pedidos:** verde primeiro, depois azul, ciano e magenta. Evite amarelo e âmbar neles, porque o amarelo é a cor das ações principais.
- **Honestidade do estado:** o LED só aparece aceso depois da confirmação do dispositivo.
- **Sem fingir hardware:** o que é simulado diz que é, como "Simular retirada" e "Conexão: Simulada".

## Tipografia

- **Barlow:** texto e dados. Tem algarismos tabulares, usados em preços e quantidades.
- **Barlow Condensed:** logo, títulos do painel e nomes de nicho.
- **Fonte monoespaçada do sistema:** somente no registro de eventos.

As fontes e as fotos vêm do projeto, então a apresentação funciona sem internet.

## Evitar

Etiqueta pequena acima de título, texto em degradê, borda colorida grossa na lateral de cards, vidro e desfoque decorativos, ícone feito com emoji, modal para o que cabe na própria tela.

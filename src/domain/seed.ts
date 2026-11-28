import { shippingCost } from './pricing'
import type { Address, Bin, BinLed, Category, LedColor, Movement, Order, PaymentMethod, Product, WarehouseState } from './types'

const DAY_MS = 86_400_000

export const SHELF_COLS = 3
export const SHELF_ROWS = 3
/** Na maquete, visto de frente, a coluna 1 fica à direita: linha A = A3, A2, A1. */
export const SHELF_MIRRORED = true
/** Estoque mínimo inicial de cada produto. Com o estoque nele ou abaixo, o LED do nicho fica azul. */
export const DEFAULT_MIN_STOCK = 2

function product(
  sku: string,
  title: string,
  category: Category,
  priceCents: number,
  listPriceCents: number | null,
  stock: number,
  binId: string | null,
  photoId: number,
  rating: number,
  reviewCount: number,
  soldCount: number,
  description: string,
  highlights: string[],
): Product {
  return {
    id: sku.toLowerCase(),
    sku,
    title,
    category,
    priceCents,
    listPriceCents,
    stock,
    minStock: DEFAULT_MIN_STOCK,
    binId,
    image: `/products/${photoId}.webp`,
    rating,
    reviewCount,
    soldCount,
    description,
    highlights,
  }
}

/** Os 9 primeiros estão nos nichos da maquete. Os demais são vendidos sem LED, com separação manual. */
function seedProducts(): Product[] {
  return [
    product('ESP-TENIS', 'Bola de Tênis Pressurizada Amarela', 'Esportes', 1990, null, 12, 'N1', 151, 4.6, 318, 1240,
      'Bola de tênis pressurizada para treinos e partidas recreativas, com feltro resistente para quadras rápidas e de saibro.',
      ['Feltro de alta durabilidade', 'Quique regular em diferentes quadras', 'Indicada para treinos e lazer']),
    product('MOD-OCUPRETO', 'Óculos de Sol Clássico Preto com Proteção UV400', 'Moda e Acessórios', 8990, 12990, 4, 'N2', 154, 4.5, 842, 3120,
      'Óculos de sol com armação clássica e lentes escuras que bloqueiam os raios UVA e UVB. Leve e confortável para o dia a dia.',
      ['Proteção UV400', 'Armação leve e resistente', 'Acompanha estojo de proteção']),
    product('MOD-RELFEM', 'Relógio de Pulso Feminino em Aço Prateado', 'Moda e Acessórios', 18990, 24990, 8, 'N3', 194, 4.7, 526, 1875,
      'Relógio analógico com caixa e pulseira em aço, mostrador preto e fecho de segurança. Combina com looks casuais e formais.',
      ['Pulseira de aço ajustável', 'Resistente a respingos', 'Garantia de 12 meses']),
    product('CAS-CANECA', 'Caneca de Alumínio Preta 350 ml', 'Casa e Móveis', 3990, null, 10, 'N4', 49, 4.4, 214, 960,
      'Caneca de alumínio com alça ergonômica e acabamento fosco. Leve, resistente a quedas e ótima para acampamento ou escritório.',
      ['Capacidade de 350 ml', 'Alumínio leve e resistente', 'Acabamento preto fosco']),
    product('BEL-BATOM', 'Batom Vermelho Matte de Longa Duração', 'Beleza', 2990, 3990, 6, 'N5', 4, 4.3, 1096, 5210,
      'Batom com acabamento matte e alta pigmentação, em um tom de vermelho clássico que dura o dia todo sem ressecar os lábios.',
      ['Alta pigmentação', 'Longa duração', 'Não testado em animais']),
    product('ELE-SELFIE', 'Bastão de Selfie com Controle Bluetooth', 'Eletrônicos', 4990, 7990, 9, 'N6', 111, 4.2, 673, 2480,
      'Bastão extensível com disparador Bluetooth e suporte giratório, compatível com a maioria dos celulares.',
      ['Disparador sem fio', 'Extensão de até 1 metro', 'Compatível com Android e iOS']),
    product('MOD-BRINCO', 'Brinco Argola Geométrica Verde', 'Moda e Acessórios', 3490, null, 3, 'N7', 183, 4.8, 129, 410,
      'Brinco leve em formato de argola com estampa geométrica verde e branca. Um toque de cor para qualquer ocasião.',
      ['Peça leve e confortável', 'Fecho tradicional', 'Livre de níquel']),
    product('CAS-FORMAGELO', 'Forma de Gelo de Silicone Azul', 'Casa e Móveis', 2490, null, 15, 'N8', 62, 4.6, 402, 1630,
      'Forma flexível de silicone que facilita desenformar os cubos, sem rachar e sem cheiro.',
      ['Silicone livre de BPA', 'Pode ir à lava-louças', 'Cubos fáceis de retirar']),
    product('CAS-VASO', 'Vaso Decorativo com Planta Artificial', 'Casa e Móveis', 5990, 7490, 7, 'N9', 46, 4.5, 288, 870,
      'Vaso preto com folhagem artificial de aparência natural. Decora sala, escritório ou varanda sem precisar de cuidados.',
      ['Não precisa regar', 'Folhagem realista', 'Base estável']),

    product('ELE-SMART128', 'Smartphone 128 GB Tela de 6,5" Azul-Violeta', 'Eletrônicos', 129900, 159900, 18, null, 129, 4.6, 2310, 8740,
      'Smartphone com tela ampla, câmera tripla e bateria para o dia inteiro. Armazenamento de 128 GB para fotos e aplicativos.',
      ['Tela de 6,5 polegadas', 'Câmera tripla', 'Bateria de longa duração']),
    product('ELE-TABLET', 'Tablet 10,5" 64 GB Wi-Fi Branco', 'Eletrônicos', 149900, 179900, 11, null, 161, 4.5, 934, 2160,
      'Tablet com tela de alta resolução, ideal para estudar, assistir a filmes e trabalhar em qualquer lugar.',
      ['Tela de 10,5 polegadas', 'Conexão Wi-Fi', '64 GB de armazenamento']),
    product('ELE-NOTE13', 'Notebook 13" 16 GB de RAM SSD 512 GB', 'Eletrônicos', 429900, 499900, 6, null, 82, 4.8, 1187, 3050,
      'Notebook fino e leve com processador de alto desempenho, SSD rápido e bateria para um dia de trabalho.',
      ['16 GB de RAM', 'SSD de 512 GB', 'Tela de 13 polegadas']),
    product('ELE-NOTE14', 'Notebook 14" 8 GB de RAM SSD 256 GB', 'Eletrônicos', 289900, null, 9, null, 81, 4.4, 756, 1920,
      'Notebook versátil para estudo e trabalho, com teclado confortável e boa autonomia de bateria.',
      ['8 GB de RAM', 'SSD de 256 GB', 'Tela de 14 polegadas']),
    product('ELE-FONE', 'Fone de Ouvido Sem Fio Esportivo', 'Eletrônicos', 14990, 19990, 22, null, 107, 4.3, 1542, 6130,
      'Fone Bluetooth leve e resistente ao suor, com ajuste firme para treinos e até 12 horas de bateria.',
      ['Até 12 horas de bateria', 'Resistente ao suor', 'Microfone integrado']),
    product('ELE-CARREG', 'Carregador Sem Fio Portátil', 'Eletrônicos', 7990, null, 30, null, 102, 4.1, 488, 1410,
      'Base de carregamento por indução com design fino, compatível com celulares que aceitam carga sem fio.',
      ['Carga por indução', 'Design fino', 'Proteção contra superaquecimento']),
    product('CAS-LIQUID', 'Liquidificador 1,5 L 600 W', 'Casa e Móveis', 16990, 21990, 14, null, 51, 4.5, 1320, 4470,
      'Liquidificador potente com copo resistente de 1,5 litro e lâminas de aço inox para sucos, vitaminas e receitas.',
      ['600 W de potência', 'Copo de 1,5 litro', 'Lâminas de aço inox']),
    product('CAS-MICRO', 'Micro-ondas 20 L Branco', 'Casa e Móveis', 59900, 69900, 8, null, 66, 4.6, 1764, 3890,
      'Micro-ondas compacto com painel digital e funções pré-programadas para o preparo do dia a dia.',
      ['Capacidade de 20 litros', 'Painel digital', 'Trava de segurança']),
    product('CAS-ABAJUR', 'Abajur de Mesa Clássico', 'Casa e Móveis', 13990, null, 5, null, 47, 4.4, 203, 540,
      'Abajur com base trabalhada e cúpula em tecido, que cria uma luz aconchegante no quarto ou na sala.',
      ['Luz suave', 'Cúpula em tecido', 'Base estável']),
    product('CAS-FRIGID', 'Frigideira Antiaderente 24 cm', 'Casa e Móveis', 8990, 11990, 0, null, 68, 4.5, 967, 2750,
      'Frigideira com revestimento antiaderente e cabo ergonômico, para cozinhar com menos óleo.',
      ['Revestimento antiaderente', 'Cabo que não esquenta', 'Serve para fogão a gás e elétrico']),
    product('CAS-MARMITA', 'Marmita Térmica de Aço Inox', 'Casa e Móveis', 7990, null, 16, null, 65, 4.2, 318, 780,
      'Marmita em aço inox com compartimentos empilháveis para levar refeições quentes ao trabalho.',
      ['Três compartimentos', 'Aço inox', 'Fecho seguro']),
    product('CAS-CADEIRA', 'Cadeira Giratória Estofada Vermelha', 'Casa e Móveis', 69900, 84900, 4, null, 14, 4.7, 412, 690,
      'Cadeira giratória com assento estofado e base de alumínio, confortável para o escritório em casa.',
      ['Giro de 360°', 'Assento estofado', 'Base de alumínio']),
    product('CAS-CRIADO', 'Criado-Mudo de Madeira', 'Casa e Móveis', 34900, null, 6, null, 13, 4.3, 176, 330,
      'Criado-mudo em madeira com acabamento escuro e espaço aberto para livros, ideal para quartos pequenos.',
      ['Madeira de acabamento escuro', 'Espaço aberto para livros', 'Fácil de montar']),
    product('MOD-OCUAVIA', 'Óculos de Sol Aviador Espelhado', 'Moda e Acessórios', 10990, null, 13, null, 155, 4.4, 391, 1120,
      'Modelo aviador com lentes degradê e armação metálica leve, um clássico que combina com tudo.',
      ['Proteção UV400', 'Armação metálica', 'Lentes degradê']),
    product('MOD-RELMAS', 'Relógio de Pulso Masculino com Pulseira de Couro', 'Moda e Acessórios', 21990, 27990, 10, null, 93, 4.6, 645, 1540,
      'Relógio com caixa dourada, mostrador claro e pulseira de couro marrom. Elegante para o dia a dia.',
      ['Pulseira de couro', 'Caixa dourada', 'Garantia de 12 meses']),
    product('MOD-MOCHILA', 'Mochila Branca de Couro Sintético', 'Moda e Acessórios', 15990, 19990, 12, null, 175, 4.5, 534, 1280,
      'Mochila espaçosa em couro sintético, com bolsos internos e alças acolchoadas.',
      ['Couro sintético', 'Alças acolchoadas', 'Bolsos internos']),
    product('MOD-BOLSA', 'Bolsa Feminina Preta de Mão', 'Moda e Acessórios', 19990, null, 7, null, 176, 4.6, 287, 760,
      'Bolsa estruturada com alça de mão e fechamento com zíper, que acompanha do trabalho ao jantar.',
      ['Fechamento com zíper', 'Alça de mão', 'Forro interno']),
    product('MOD-TENIS', 'Tênis Esportivo Branco e Vermelho', 'Moda e Acessórios', 22990, 29990, 19, null, 91, 4.5, 1423, 4890,
      'Tênis leve com solado amortecido e cabedal respirável, para corrida e uso casual.',
      ['Solado amortecido', 'Cabedal respirável', 'Palmilha confortável']),
    product('MOD-CAMISA', 'Camisa Xadrez Masculina de Manga Longa', 'Moda e Acessórios', 8990, null, 24, null, 85, 4.3, 612, 1830,
      'Camisa xadrez em tecido macio, com botões frontais e caimento regular.',
      ['Tecido macio', 'Caimento regular', 'Manga longa']),
    product('BEL-ESMALTE', 'Esmalte Vermelho de Secagem Rápida', 'Beleza', 1490, null, 28, null, 5, 4.4, 758, 3320,
      'Esmalte de cor intensa, secagem rápida e brilho duradouro, com pincel que facilita a aplicação.',
      ['Secagem rápida', 'Brilho duradouro', 'Pincel de precisão']),
    product('ESP-BASQUETE', 'Bola de Basquete Oficial Tamanho 7', 'Esportes', 9990, null, 11, null, 140, 4.6, 433, 1190,
      'Bola de basquete com ótima aderência, para quadras internas e externas.',
      ['Tamanho oficial 7', 'Ótima aderência', 'Uso interno e externo']),
    product('ESP-RAQUETE', 'Raquete de Tênis Vermelha', 'Esportes', 24990, 31990, 6, null, 152, 4.5, 241, 520,
      'Raquete leve com ótimo equilíbrio entre potência e controle, indicada para quem está evoluindo no esporte.',
      ['Estrutura leve', 'Cabo emborrachado', 'Boa potência e controle']),
  ]
}

/** N1 = A1 ... N9 = C3. O LED e o sensor de cada nicho seguem a mesma ordem no ESP32. */
function seedBins(): Bin[] {
  return Array.from({ length: SHELF_COLS * SHELF_ROWS }, (_, index) => ({
    id: `N${index + 1}`,
    code: `${'ABC'[Math.floor(index / SHELF_COLS)]}${(index % SHELF_COLS) + 1}`,
    number: index + 1,
    ledIndex: index,
  }))
}

const emptyLed = (): BinLed => ({
  desired: null,
  confirmed: null,
  orderId: null,
  lastOrderId: null,
  sensor: null,
  sensorAt: null,
  lastPickAt: null,
})

function seedOrders(products: Product[], now: number): Order[] {
  const order = (
    id: string,
    daysAgo: number,
    name: string,
    city: string,
    color: LedColor,
    payment: PaymentMethod,
    items: [string, number][],
  ): Order => {
    const createdAt = now - daysAgo * DAY_MS
    const lines = items.map(([sku, qty]) => {
      const item = products.find((candidate) => candidate.sku === sku)!
      return {
        productId: item.id,
        sku,
        title: item.title,
        image: item.image,
        binId: item.binId,
        qty,
        pickedQty: qty,
        unitPriceCents: item.priceCents,
        pickedAt: createdAt + 600_000,
        removedAt: createdAt + 300_000,
      }
    })
    const subtotal = lines.reduce((sum, line) => sum + line.unitPriceCents * line.qty, 0)
    const shippingCents = shippingCost('normal', subtotal)
    const address: Address = { name, cep: '01000-000', street: 'Rua de Demonstração', number: id, city, state: 'SP' }
    return {
      id,
      address,
      shipping: 'normal',
      shippingCents,
      payment,
      createdAt,
      completedAt: createdAt + 900_000,
      lines,
      totalCents: subtotal + shippingCents,
      color,
      status: 'concluido',
    }
  }

  return [
    order('1034', 11.3, 'Renata Prado', 'Campinas', 'verde', 'pix', [['MOD-RELFEM', 1], ['CAS-CANECA', 2]]),
    order('1035', 9.6, 'Colégio Técnico Aurora', 'São Paulo', 'verde', 'boleto', [['ESP-TENIS', 6], ['ELE-SELFIE', 1]]),
    order('1036', 8.1, 'Igor Teles', 'Santos', 'verde', 'cartao', [['ELE-FONE', 1]]),
    order('1037', 6.4, 'Oficina Ponto Solda', 'Guarulhos', 'verde', 'pix', [['CAS-VASO', 1], ['CAS-FORMAGELO', 2]]),
    order('1038', 4.9, 'Bianca Moura', 'São Paulo', 'verde', 'cartao', [['BEL-BATOM', 2], ['MOD-BRINCO', 1]]),
    order('1039', 2.7, 'Davi Rezende', 'Osasco', 'verde', 'cartao', [['MOD-OCUPRETO', 1], ['MOD-TENIS', 1]]),
    order('1040', 0.8, 'Lívia Campos', 'Sorocaba', 'verde', 'pix', [['ESP-TENIS', 2], ['CAS-CANECA', 1]]),
  ]
}

function seedMovements(products: Product[], orders: Order[], now: number): Movement[] {
  const entries = products
    .filter((item) => item.binId)
    .map((item) => ({
      at: now - 14 * DAY_MS,
      type: 'entrada' as const,
      productId: item.id,
      title: item.title,
      qty: item.stock + 5,
      origin: 'ESP32-CAM',
    }))
  const exits = orders.flatMap((order) =>
    order.lines.map((line) => ({
      at: line.pickedAt ?? order.createdAt,
      type: 'saida' as const,
      productId: line.productId,
      title: line.title,
      qty: line.qty,
      origin: `Pedido #${order.id}`,
    })),
  )
  return [...entries, ...exits].sort((a, b) => a.at - b.at).map((movement, index) => ({ ...movement, id: index + 1 }))
}

export function seedState(now = Date.now()): WarehouseState {
  const products = seedProducts()
  const bins = seedBins()
  const orders = seedOrders(products, now)
  const movements = seedMovements(products, orders, now)
  return {
    products,
    bins,
    orders,
    movements,
    leds: Object.fromEntries(bins.map((bin) => [bin.id, emptyLed()])),
    device: {
      id: 'esp32-armazem-01',
      online: false,
      rssi: null,
      uptimeS: null,
      freeHeapKb: null,
      lastSeenAt: null,
      lastCameraRead: null,
      camera: null,
      transport: 'wifi',
    },
    log: [],
    nextOrder: 1041,
    nextCommand: 1,
    nextLog: 1,
    nextMovement: movements.length + 1,
  }
}

/**
 * Cores do LED de cada nicho, em ordem de prioridade (regra do grupo, 2026-11-27):
 * vermelho = o sensor não vê produto (sem estoque), verde = coleta pendente, azul = estoque no mínimo.
 */
export type LedColor = 'vermelho' | 'verde' | 'azul'

export type CameraMode = 'entrada' | 'saida'

export const CATEGORIES = ['Eletrônicos', 'Casa e Móveis', 'Moda e Acessórios', 'Beleza', 'Esportes'] as const
export type Category = (typeof CATEGORIES)[number]

export const LOW_STOCK = 5

export interface Product {
  id: string
  sku: string
  title: string
  description: string
  highlights: string[]
  category: Category
  priceCents: number
  listPriceCents: number | null
  stock: number
  /** Estoque mínimo: com o estoque neste valor ou abaixo, o LED do nicho fica azul. */
  minStock: number
  binId: string | null
  image: string
  rating: number
  reviewCount: number
  soldCount: number
}

export type ProductDraft = Pick<
  Product,
  'sku' | 'title' | 'description' | 'category' | 'priceCents' | 'listPriceCents' | 'stock' | 'minStock' | 'binId' | 'image'
> & { id?: string }

export interface Bin {
  id: string
  /** Nome do nicho na maquete: A1 a C3. Visto de frente, o A1 fica em cima à direita. */
  code: string
  number: number
  /** Posição do LED na corrente: A1 = 0 ... C3 = 8. É também a posição do sensor no ESP32. */
  ledIndex: number
}

export interface BinLed {
  /** Cor que o nicho deve mostrar pela regra. */
  desired: LedColor | null
  /** Cor que o ESP32 informou estar mostrando (null com ele offline ou com o LED apagado). */
  confirmed: LedColor | null
  /** Pedido aguardando coleta neste nicho. */
  orderId: string | null
  lastOrderId: string | null
  /** Último estado do sensor: true = tem produto, false = vazio, null = desconhecido. */
  sensor: boolean | null
  sensorAt: number | null
  /** Quando o sensor viu o item de um pedido sair do nicho. */
  lastPickAt: number | null
}

export type LedPhase = 'off' | 'pending' | 'on' | 'clearing'

export function ledPhase(led: BinLed): LedPhase {
  if (led.desired) return led.confirmed === led.desired ? 'on' : 'pending'
  return led.confirmed ? 'clearing' : 'off'
}

export interface Address {
  name: string
  cep: string
  street: string
  number: string
  city: string
  state: string
}

export type ShippingMethod = 'normal' | 'expresso'
export type PaymentMethod = 'pix' | 'cartao' | 'boleto'

export interface OrderLine {
  productId: string
  sku: string
  title: string
  image: string
  binId: string | null
  qty: number
  pickedQty: number
  unitPriceCents: number
  pickedAt: number | null
  /** O sensor viu o item sair do nicho; a baixa só acontece com o QR lido na saída. */
  removedAt: number | null
}

export type OrderStatus = 'separando' | 'concluido'

export interface Order {
  id: string
  address: Address
  shipping: ShippingMethod
  shippingCents: number
  payment: PaymentMethod
  createdAt: number
  completedAt: number | null
  lines: OrderLine[]
  totalCents: number
  color: LedColor
  status: OrderStatus
}

export type MovementType = 'entrada' | 'saida' | 'ajuste'

export interface Movement {
  id: number
  at: number
  type: MovementType
  productId: string
  title: string
  qty: number
  origin: string
}

export interface CameraRead {
  code: string
  at: number
  mode: CameraMode
  ok: boolean
  message: string
}

/** A ESP32-CAM avisa o servidor de tempos em tempos qual é o IP dela na rede local. */
export interface CameraDevice {
  ip: string
  rssi: number | null
  lastSeenAt: number
}

/** A CAM avisa a cada 15 s; sem aviso por este tempo, conta como desligada. */
export const CAMERA_ONLINE_MS = 40_000

export const cameraOnline = (camera: CameraDevice | null | undefined, at: number) =>
  Boolean(camera && at - camera.lastSeenAt < CAMERA_ONLINE_MS)

export interface Device {
  id: string
  online: boolean
  rssi: number | null
  uptimeS: number | null
  freeHeapKb: number | null
  lastSeenAt: number | null
  lastCameraRead: CameraRead | null
  /** Opcional: estados salvos antes da câmera existir não têm o campo. */
  camera?: CameraDevice | null
  transport: 'simulado' | 'wifi'
}

export type LogKind = 'http' | 'led' | 'sensor' | 'camera' | 'device' | 'order'

export interface LogEntry {
  id: number
  at: number
  kind: LogKind
  text: string
  orderId: string | null
}

export interface WarehouseState {
  products: Product[]
  bins: Bin[]
  orders: Order[]
  movements: Movement[]
  leds: Record<string, BinLed>
  device: Device
  log: LogEntry[]
  nextOrder: number
  nextCommand: number
  nextLog: number
  nextMovement: number
}

export interface OrderRequest {
  address: Address
  shipping: ShippingMethod
  payment: PaymentMethod
  lines: { productId: string; qty: number }[]
}

export type Action =
  | { type: 'order/create'; order: OrderRequest }
  | { type: 'order/pickManual'; orderId: string; productId: string }
  | { type: 'product/save'; product: ProductDraft }
  | { type: 'product/delete'; id: string }
  | { type: 'niche/assign'; binId: string; productId: string | null }
  | { type: 'stock/entry'; productId: string; qty: number }
  /** QR lido na câmera: em "entrada" soma 1 ao estoque; em "saida" tira 1 e conclui a coleta pendente. */
  | { type: 'camera/read'; code: string; mode: CameraMode }
  /** Só na simulação: tira ou põe o produto do nicho. */
  | { type: 'device/sensor'; binId: string }
  /** Só na simulação: liga ou desliga o ESP32. */
  | { type: 'device/power'; on: boolean }
  | { type: 'demo/reset' }

export type ActionResult = { ok: true; orderId?: string; message?: string } | { ok: false; error: string }

/** Ações que a loja pode fazer sem a senha do painel. */
export const PUBLIC_ACTIONS: Action['type'][] = ['order/create']

export const nicheLabel = (bin: Bin) => bin.code

/** O item saiu do nicho, mas o QR da saída ainda não foi lido. */
export const lineAwaitingQr = (line: OrderLine) => line.removedAt !== null && lineOpenQty(line) > 0

export const lineOpenQty = (line: OrderLine) => line.qty - line.pickedQty

export function reservedQty(orders: Order[], productId: string) {
  let reserved = 0
  for (const order of orders) {
    if (order.status !== 'separando') continue
    for (const line of order.lines) {
      if (line.productId === productId) reserved += lineOpenQty(line)
    }
  }
  return reserved
}

/** O estoque físico só baixa na retirada. O que já foi vendido fica reservado até lá. */
export const availableQty = (product: Product, orders: Order[]) =>
  Math.max(0, product.stock - reservedQty(orders, product.id))

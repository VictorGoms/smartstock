export type LedColor = 'verde' | 'azul' | 'ciano' | 'magenta'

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
  binId: string | null
  image: string
  rating: number
  reviewCount: number
  soldCount: number
}

export type ProductDraft = Pick<
  Product,
  'sku' | 'title' | 'description' | 'category' | 'priceCents' | 'listPriceCents' | 'stock' | 'binId' | 'image'
> & { id?: string }

export interface Bin {
  id: string
  number: number
  ledIndex: number
}

export interface BinLed {
  desired: LedColor | null
  confirmed: LedColor | null
  orderId: string | null
  lastOrderId: string | null
  inFlight: string | null
  sentAt: number | null
  confirmedAt: number | null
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

export interface Device {
  id: string
  online: boolean
  rssi: number | null
  uptimeS: number | null
  freeHeapKb: number | null
  lastLatencyMs: number | null
  lastCameraRead: { code: string; at: number } | null
  transport: 'simulado' | 'mqtt'
}

export type LogKind = 'http' | 'publish' | 'ack' | 'sensor' | 'camera' | 'device' | 'order'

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
  | { type: 'device/sensor'; binId: string }
  | { type: 'device/camera'; code: string }
  | { type: 'device/power'; on: boolean }
  | { type: 'demo/reset' }

export type ActionResult = { ok: true; orderId?: string } | { ok: false; error: string }

export const nicheLabel = (bin: Bin) => `Nicho ${bin.number}`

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

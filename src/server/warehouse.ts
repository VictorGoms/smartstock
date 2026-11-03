import { shippingCost, PAYMENT_OPTIONS, SHIPPING_OPTIONS } from '../domain/pricing'
import { seedState } from '../domain/seed'
import { availableQty, CATEGORIES, lineOpenQty, nicheLabel } from '../domain/types'
import type {
  Action,
  ActionResult,
  BinLed,
  LedColor,
  LogKind,
  MovementType,
  Order,
  OrderLine,
  OrderRequest,
  Product,
  ProductDraft,
  WarehouseState,
} from '../domain/types'
import { LED_COLORS, LED_TOPIC_COMMANDS } from '../iot/ledTransport'
import type { DeviceEvent, LedCommand, LedTransport } from '../iot/ledTransport'

const LOG_LIMIT = 200
const COLOR_ROTATION: LedColor[] = ['verde', 'azul', 'ciano', 'magenta']

interface Options {
  initial: WarehouseState
  transport: LedTransport
  onChange: (state: WarehouseState) => void
  now?: () => number
}

/** Regras do armazém, sem dependência de navegador: migram para o backend real como estão. */
export function createWarehouse({ initial, transport, onChange, now = Date.now }: Options) {
  let state = initial
  state.device.transport = transport.kind
  markDeviceUnknown()

  const unsubscribe = transport.onEvent((event) => {
    handleDeviceEvent(event)
    onChange(state)
  })

  function log(kind: LogKind, text: string, orderId: string | null = null) {
    state.log.push({ id: state.nextLog++, at: now(), kind, text, orderId })
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
  }

  function addMovement(type: MovementType, product: Pick<Product, 'id' | 'title'>, qty: number, origin: string) {
    state.movements.push({
      id: state.nextMovement++,
      at: now(),
      type,
      productId: product.id,
      title: product.title,
      qty,
      origin,
    })
  }

  function markDeviceUnknown() {
    state.device.online = false
    for (const led of Object.values(state.leds)) {
      led.confirmed = null
      led.inFlight = null
      led.sentAt = null
    }
  }

  function nextPick(binId: string) {
    for (const order of state.orders) {
      if (order.status !== 'separando') continue
      const line = order.lines.find((candidate) => candidate.binId === binId && lineOpenQty(candidate) > 0)
      if (line) return { order, line }
    }
    return null
  }

  function reconcile() {
    for (const bin of state.bins) {
      const led = state.leds[bin.id]
      const pick = nextPick(bin.id)
      led.desired = pick?.order.color ?? null
      led.orderId = pick?.order.id ?? null
      if (led.orderId) led.lastOrderId = led.orderId
      if (state.device.online && !led.inFlight && led.desired !== led.confirmed) {
        sendCommand(bin.id, bin.ledIndex, led)
      }
    }
  }

  function sendCommand(binId: string, ledIndex: number, led: BinLed) {
    const command: LedCommand = {
      id: `cmd-${state.nextCommand++}`,
      bin: binId,
      led: ledIndex,
      action: led.desired ? 'on' : 'off',
      color: led.desired,
      rgb: led.desired ? LED_COLORS[led.desired].rgb : null,
      orderId: led.orderId ?? led.lastOrderId,
    }
    led.inFlight = command.id
    led.sentAt = now()
    log('publish', `PUBLISH ${LED_TOPIC_COMMANDS} ${JSON.stringify(command)}`, command.orderId)
    transport.send(command)
  }

  /** Baixa no estoque: o físico só diminui aqui, quando o item realmente sai. */
  function registerPick(order: Order, line: OrderLine, qty: number, origin: string) {
    const product = state.products.find((candidate) => candidate.id === line.productId)
    line.pickedQty += qty
    if (lineOpenQty(line) === 0) line.pickedAt = now()
    if (product) product.stock = Math.max(0, product.stock - qty)
    addMovement('saida', { id: line.productId, title: line.title }, qty, `Pedido #${order.id} · ${origin}`)
    if (order.lines.every((candidate) => lineOpenQty(candidate) === 0)) {
      order.status = 'concluido'
      order.completedAt = now()
      log('order', `Pedido #${order.id} separado e concluído`, order.id)
    }
  }

  function handleDeviceEvent(event: DeviceEvent) {
    switch (event.type) {
      case 'online':
        state.device.online = true
        log('device', `${state.device.id} online`)
        reconcile()
        break
      case 'offline':
        markDeviceUnknown()
        log('device', `${state.device.id} offline: estado dos LEDs desconhecido até ele voltar`)
        break
      case 'heartbeat':
        state.device.rssi = event.rssi
        state.device.uptimeS = event.uptimeS
        state.device.freeHeapKb = event.freeHeapKb
        break
      case 'ack': {
        const led = state.leds[event.bin]
        if (!led || led.inFlight !== event.commandId) break
        const latency = led.sentAt === null ? null : Math.round(now() - led.sentAt)
        led.confirmed = event.color
        led.confirmedAt = now()
        led.inFlight = null
        led.sentAt = null
        state.device.lastLatencyMs = latency
        const change = event.color ? `aceso em ${LED_COLORS[event.color].label.toLowerCase()}` : 'apagado'
        log('ack', `ACK ${event.commandId} · ${event.bin} ${change} · ${latency ?? '?'} ms`, led.orderId ?? led.lastOrderId)
        reconcile()
        break
      }
      case 'pick': {
        const led = state.leds[event.bin]
        const bin = state.bins.find((candidate) => candidate.id === event.bin)
        if (!led || !bin) break
        led.lastPickAt = now()
        // Só vale como retirada se o LED estava aceso; o ESP32 já o apagou sozinho.
        const pick = led.confirmed ? nextPick(event.bin) : null
        led.confirmed = null
        if (!pick) {
          log('sensor', `Sensor do ${nicheLabel(bin)} detectou movimento sem retirada pendente`)
          break
        }
        log('sensor', `Sensor do ${nicheLabel(bin)} detectou a retirada · pedido #${pick.order.id}`, pick.order.id)
        registerPick(pick.order, pick.line, 1, `${nicheLabel(bin)} (sensor)`)
        reconcile()
        break
      }
      case 'camera': {
        state.device.lastCameraRead = { code: event.code, at: now() }
        const product = state.products.find((candidate) => candidate.sku === event.code)
        if (!product) {
          log('camera', `ESP32-CAM leu ${event.code}: código não cadastrado`)
          break
        }
        product.stock += 1
        addMovement('entrada', product, 1, 'ESP32-CAM')
        log('camera', `ESP32-CAM leu ${event.code}: entrada de 1 un. de ${product.title}`)
        break
      }
    }
  }

  function pickColor(): LedColor {
    const inUse = new Set(
      state.orders
        .filter((order) => order.status === 'separando' && order.lines.some((line) => line.binId && lineOpenQty(line) > 0))
        .map((order) => order.color),
    )
    return COLOR_ROTATION.find((color) => !inUse.has(color)) ?? COLOR_ROTATION[state.nextOrder % COLOR_ROTATION.length]
  }

  function createOrder({ address, shipping, payment, lines }: OrderRequest): ActionResult {
    const required = [address.name, address.cep, address.street, address.number, address.city, address.state]
    if (required.some((value) => !value?.trim())) return { ok: false, error: 'Preencha todos os dados de entrega.' }
    if (!/^\d{5}-?\d{3}$/.test(address.cep.trim())) return { ok: false, error: 'Informe um CEP válido, como 01000-000.' }
    if (!(shipping in SHIPPING_OPTIONS)) return { ok: false, error: 'Escolha uma forma de entrega.' }
    if (!(payment in PAYMENT_OPTIONS)) return { ok: false, error: 'Escolha uma forma de pagamento.' }
    if (lines.length === 0) return { ok: false, error: 'O carrinho está vazio.' }

    const resolved: { product: Product; qty: number }[] = []
    for (const { productId, qty } of lines) {
      const product = state.products.find((candidate) => candidate.id === productId)
      if (!product) return { ok: false, error: 'Um produto do carrinho não está mais disponível.' }
      if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: `Quantidade inválida de ${product.title}.` }
      const available = availableQty(product, state.orders)
      if (qty > available) {
        return {
          ok: false,
          error: available
            ? `Só restam ${available} de ${product.title}. Ajuste a quantidade.`
            : `${product.title} esgotou. Remova o item do carrinho.`,
        }
      }
      resolved.push({ product, qty })
    }

    const id = String(state.nextOrder)
    const color = pickColor()
    state.nextOrder += 1
    const subtotal = resolved.reduce((sum, { product, qty }) => sum + product.priceCents * qty, 0)
    const shippingCents = shippingCost(shipping, subtotal)
    state.orders.push({
      id,
      address: { ...address, name: address.name.trim() },
      shipping,
      shippingCents,
      payment,
      createdAt: now(),
      completedAt: null,
      color,
      status: 'separando',
      totalCents: subtotal + shippingCents,
      lines: resolved.map(({ product, qty }) => ({
        productId: product.id,
        sku: product.sku,
        title: product.title,
        image: product.image,
        binId: product.binId,
        qty,
        pickedQty: 0,
        unitPriceCents: product.priceCents,
        pickedAt: null,
      })),
    })
    log('http', `POST /api/pedidos → 201 · pedido #${id} · ${resolved.length} item(ns)`, id)
    const manual = resolved.filter(({ product }) => !product.binId).length
    if (manual) log('order', `Pedido #${id}: ${manual} item(ns) sem nicho, separação manual`, id)
    reconcile()
    return { ok: true, orderId: id }
  }

  function pickManual(orderId: string, productId: string): ActionResult {
    const order = state.orders.find((candidate) => candidate.id === orderId)
    const line = order?.lines.find((candidate) => candidate.productId === productId)
    if (!order || !line) return { ok: false, error: 'Item não encontrado neste pedido.' }
    if (line.binId) return { ok: false, error: 'Este item está em um nicho: a retirada vem do sensor.' }
    const open = lineOpenQty(line)
    if (open === 0) return { ok: false, error: 'Este item já foi separado.' }
    log('order', `Separação manual: ${open} un. de ${line.title} · pedido #${order.id}`, order.id)
    registerPick(order, line, open, 'separação manual')
    reconcile()
    return { ok: true }
  }

  /** Itens ainda não separados acompanham o nicho atual do produto. */
  function syncOpenLines(product: Product) {
    for (const order of state.orders) {
      if (order.status !== 'separando') continue
      for (const line of order.lines) {
        if (line.productId === product.id && lineOpenQty(line) > 0) line.binId = product.binId
      }
    }
  }

  function saveProduct(draft: ProductDraft): ActionResult {
    const title = draft.title.trim()
    const sku = draft.sku.trim().toUpperCase()
    if (!title) return { ok: false, error: 'Informe o nome do produto.' }
    if (!sku) return { ok: false, error: 'Informe o SKU.' }
    if (!CATEGORIES.includes(draft.category)) return { ok: false, error: 'Categoria inválida.' }
    if (!Number.isInteger(draft.priceCents) || draft.priceCents <= 0) {
      return { ok: false, error: 'O preço precisa ser maior que zero.' }
    }
    if (draft.listPriceCents !== null && draft.listPriceCents <= draft.priceCents) {
      return { ok: false, error: 'O preço anterior precisa ser maior que o preço atual.' }
    }
    if (!Number.isInteger(draft.stock) || draft.stock < 0) {
      return { ok: false, error: 'O estoque precisa ser um número inteiro, zero ou maior.' }
    }
    if (state.products.some((product) => product.sku === sku && product.id !== draft.id)) {
      return { ok: false, error: `Já existe um produto com o SKU ${sku}.` }
    }
    if (draft.binId) {
      const bin = state.bins.find((candidate) => candidate.id === draft.binId)
      if (!bin) return { ok: false, error: 'Esse nicho não existe.' }
      const occupant = state.products.find((product) => product.binId === draft.binId && product.id !== draft.id)
      if (occupant) return { ok: false, error: `O ${nicheLabel(bin)} já guarda ${occupant.title}.` }
    }

    const fields = { ...draft, title, sku, description: draft.description.trim() }
    const existing = state.products.find((product) => product.id === draft.id)
    if (existing) {
      const difference = fields.stock - existing.stock
      Object.assign(existing, fields)
      if (difference !== 0) addMovement('ajuste', existing, difference, 'Edição do produto')
      syncOpenLines(existing)
    } else {
      const created: Product = {
        ...fields,
        id: `p-${now().toString(36)}-${state.products.length}`,
        highlights: [],
        rating: 0,
        reviewCount: 0,
        soldCount: 0,
      }
      state.products.push(created)
      if (created.stock > 0) addMovement('entrada', created, created.stock, 'Cadastro do produto')
    }
    reconcile()
    return { ok: true }
  }

  function deleteProduct(id: string): ActionResult {
    const blocking = state.orders.find(
      (order) =>
        order.status === 'separando' && order.lines.some((line) => line.productId === id && lineOpenQty(line) > 0),
    )
    if (blocking) return { ok: false, error: `O pedido #${blocking.id} ainda está separando este produto.` }
    state.products = state.products.filter((product) => product.id !== id)
    return { ok: true }
  }

  function assignNiche(binId: string, productId: string | null): ActionResult {
    const bin = state.bins.find((candidate) => candidate.id === binId)
    if (!bin) return { ok: false, error: 'Esse nicho não existe.' }
    const product = productId ? state.products.find((candidate) => candidate.id === productId) : null
    if (productId && !product) return { ok: false, error: 'Produto não encontrado.' }

    const occupant = state.products.find((candidate) => candidate.binId === binId)
    if (occupant && occupant !== product) {
      occupant.binId = null
      syncOpenLines(occupant)
    }
    if (product) {
      product.binId = binId
      syncOpenLines(product)
      log('device', `${nicheLabel(bin)} agora guarda ${product.title}`)
    } else {
      log('device', `${nicheLabel(bin)} ficou livre`)
    }
    reconcile()
    return { ok: true }
  }

  function stockEntry(productId: string, qty: number): ActionResult {
    const product = state.products.find((candidate) => candidate.id === productId)
    if (!product) return { ok: false, error: 'Produto não encontrado.' }
    if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: 'Informe uma quantidade inteira, maior que zero.' }
    product.stock += qty
    addMovement('entrada', product, qty, 'Manual')
    return { ok: true }
  }

  function resetDemo(): ActionResult {
    const previous = state.leds
    const online = state.device.online
    state = seedState(now())
    state.device.transport = transport.kind
    state.device.online = online
    for (const [binId, led] of Object.entries(state.leds)) led.confirmed = previous[binId]?.confirmed ?? null
    log('device', 'Dados de demonstração restaurados')
    reconcile()
    return { ok: true }
  }

  function run(action: Action): ActionResult {
    switch (action.type) {
      case 'order/create':
        return createOrder(action.order)
      case 'order/pickManual':
        return pickManual(action.orderId, action.productId)
      case 'product/save':
        return saveProduct(action.product)
      case 'product/delete':
        return deleteProduct(action.id)
      case 'niche/assign':
        return assignNiche(action.binId, action.productId)
      case 'stock/entry':
        return stockEntry(action.productId, action.qty)
      case 'demo/reset':
        return resetDemo()
      case 'device/sensor':
        if (!transport.simulator) return { ok: false, error: 'Disponível apenas na simulação.' }
        transport.simulator.triggerSensor(action.binId)
        return { ok: true }
      case 'device/camera':
        if (!transport.simulator) return { ok: false, error: 'Disponível apenas na simulação.' }
        transport.simulator.readCode(action.code)
        return { ok: true }
      case 'device/power':
        if (!transport.simulator) return { ok: false, error: 'Disponível apenas na simulação.' }
        transport.simulator.setPower(action.on)
        return { ok: true }
    }
  }

  return {
    state: () => state,
    handle(action: Action): ActionResult {
      const result = run(action)
      onChange(state)
      return result
    },
    close() {
      unsubscribe()
      transport.close()
    },
  }
}

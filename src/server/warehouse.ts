import { shippingCost, PAYMENT_OPTIONS, SHIPPING_OPTIONS } from '../domain/pricing'
import { seedState } from '../domain/seed'
import { availableQty, cameraOnline, CATEGORIES, lineOpenQty, nicheLabel } from '../domain/types'
import type {
  Action,
  ActionResult,
  Bin,
  CameraMode,
  LogKind,
  MovementType,
  Order,
  OrderLine,
  OrderRequest,
  Product,
  ProductDraft,
  WarehouseState,
} from '../domain/types'
import { ledColorFor } from '../iot/device'
import type { DeviceReport, NicheFlags } from '../iot/device'

const LOG_LIMIT = 200
/** O mesmo código lido de novo neste intervalo é ignorado (etiqueta parada na frente da câmera). */
const CAMERA_REPEAT_MS = 3000
/** Sem mudanças, o estado do ESP32 (sinal, tempo ligado) vai para as telas só de tempos em tempos. */
const HEARTBEAT_PUBLISH_MS = 5000

export interface Simulator {
  toggleSensor(ledIndex: number): void
  setPower(on: boolean): void
}

interface Options {
  initial: WarehouseState
  onChange: (state: WarehouseState) => void
  now?: () => number
  /** Presente só quando o servidor roda com o ESP32 simulado. */
  simulator?: Simulator
}

/**
 * Regras do armazém, sem dependência de navegador nem de rede.
 *
 * LEDs (prioridade vermelho > verde > azul):
 * - vermelho: o sensor não vê produto. O estoque do produto do nicho é zerado.
 * - verde: há pedido esperando a coleta. Apaga quando o sensor vê o item sair ou com o QR da saída.
 * - azul: estoque no mínimo ou abaixo.
 * O pedido só conclui quando o QR é lido na saída da câmera.
 */
export function createWarehouse({ initial, onChange, now = Date.now, simulator }: Options) {
  let state = initial
  let lastPublish = 0
  state.device.transport = simulator ? 'simulado' : 'wifi'
  markDeviceUnknown()
  reconcile()

  function publish() {
    lastPublish = now()
    onChange(state)
  }

  function log(kind: LogKind, text: string, orderId: string | null = null) {
    state.log.push({ id: state.nextLog++, at: now(), kind, text, orderId })
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
  }

  function addMovement(type: MovementType, product: Pick<Product, 'id' | 'title'>, qty: number, origin: string) {
    state.movements.push({ id: state.nextMovement++, at: now(), type, productId: product.id, title: product.title, qty, origin })
  }

  function markDeviceUnknown() {
    state.device.online = false
    for (const led of Object.values(state.leds)) led.confirmed = null
  }

  function binProduct(binId: string) {
    return state.products.find((product) => product.binId === binId)
  }

  /** Próximo item de pedido esperando a coleta neste nicho (o sensor ainda não o viu sair). */
  function pendingPick(binId: string) {
    for (const order of state.orders) {
      if (order.status !== 'separando') continue
      const line = order.lines.find(
        (candidate) => candidate.binId === binId && lineOpenQty(candidate) > 0 && candidate.removedAt === null,
      )
      if (line) return { order, line }
    }
    return null
  }

  function flagsFor(bin: Bin): NicheFlags {
    const product = binProduct(bin.id)
    if (!product) return { coleta: false, minimo: false }
    return { coleta: pendingPick(bin.id) !== null, minimo: product.stock <= product.minStock }
  }

  /** Ordens para o ESP32, na ordem dos LEDs (A1 = 0 ... C3 = 8). */
  function flags(): NicheFlags[] {
    return [...state.bins].sort((a, b) => a.ledIndex - b.ledIndex).map(flagsFor)
  }

  function reconcile() {
    for (const bin of state.bins) {
      const led = state.leds[bin.id]
      const pick = pendingPick(bin.id)
      led.orderId = pick?.order.id ?? null
      if (led.orderId) led.lastOrderId = led.orderId
      // Mesma conta do firmware, para o painel mostrar o que a maquete deve estar mostrando.
      led.desired = ledColorFor(led.sensor, flagsFor(bin))
    }
  }

  /** Baixa no estoque: só acontece quando o item realmente sai (QR da saída ou separação manual). */
  function registerPick(order: Order, line: OrderLine, qty: number, origin: string) {
    const product = state.products.find((candidate) => candidate.id === line.productId)
    line.pickedQty += qty
    // Se ainda faltam unidades, o nicho volta a acender o verde para a próxima.
    line.removedAt = null
    if (lineOpenQty(line) === 0) line.pickedAt = now()
    if (product) product.stock = Math.max(0, product.stock - qty)
    addMovement('saida', { id: line.productId, title: line.title }, qty, `Pedido #${order.id} · ${origin}`)
    if (order.lines.every((candidate) => lineOpenQty(candidate) === 0)) {
      order.status = 'concluido'
      order.completedAt = now()
      log('order', `Pedido #${order.id} concluído`, order.id)
    }
  }

  function sensorChanged(bin: Bin, present: boolean) {
    const label = nicheLabel(bin)
    if (present) {
      log('sensor', `${label}: produto de volta no nicho`)
      return
    }
    const product = binProduct(bin.id)
    const pick = pendingPick(bin.id)
    if (pick) {
      pick.line.removedAt = now()
      state.leds[bin.id].lastPickAt = now()
      log('sensor', `${label}: o item do pedido #${pick.order.id} saiu do nicho. Falta ler o QR na saída`, pick.order.id)
    }
    if (product && product.stock > 0) {
      addMovement('ajuste', product, -product.stock, `${label} vazio (sensor)`)
      product.stock = 0
      log('sensor', `${label} vazio: estoque de ${product.title} zerado`)
    } else if (!pick) {
      log('sensor', `${label} vazio`)
    }
  }

  /** Chamado a cada sincronização do ESP32. Devolve as ordens de coleta e mínimo de cada nicho. */
  function deviceSync(report: DeviceReport): NicheFlags[] {
    let changed = false
    const { device } = state
    if (!device.online) {
      device.online = true
      changed = true
      log('device', `${device.id} online`)
    }
    device.lastSeenAt = now()
    device.rssi = report.rssi
    device.uptimeS = report.uptimeS
    device.freeHeapKb = report.freeHeapKb

    const desiredBefore = state.bins.map((bin) => state.leds[bin.id].desired).join()
    for (const bin of state.bins) {
      const led = state.leds[bin.id]
      const present = report.sensors[bin.ledIndex] ?? null
      if (present !== null && present !== led.sensor) {
        const before = led.sensor
        led.sensor = present
        led.sensorAt = now()
        changed = true
        // Na primeira notícia do sensor, só um nicho vazio importa (zera o estoque).
        if (before !== null || !present) sensorChanged(bin, present)
      }
      const shown = report.shown[bin.ledIndex] ?? null
      if (shown !== led.confirmed) {
        led.confirmed = shown
        changed = true
      }
    }
    reconcile()
    if (state.bins.map((bin) => state.leds[bin.id].desired).join() !== desiredBefore) changed = true
    if (changed || now() - lastPublish >= HEARTBEAT_PUBLISH_MS) publish()
    return flags()
  }

  /** A ESP32-CAM avisa qual é o IP dela, para a página da câmera achá-la sem ninguém digitar. */
  function cameraPing(ip: string, rssi: number | null) {
    const before = state.device.camera
    if (!before || before.ip !== ip || !cameraOnline(before, now())) log('camera', `Câmera conectada em ${ip}`)
    state.device.camera = { ip, rssi, lastSeenAt: now() }
    publish()
  }

  function deviceOffline() {
    if (!state.device.online) return
    markDeviceUnknown()
    log('device', `${state.device.id} offline: os LEDs voltam a ser confirmados quando ele reconectar`)
    publish()
  }

  function findLineForExit(productId: string) {
    let fallback: { order: Order; line: OrderLine } | null = null
    for (const order of state.orders) {
      if (order.status !== 'separando') continue
      for (const line of order.lines) {
        if (line.productId !== productId || lineOpenQty(line) === 0) continue
        if (line.removedAt !== null) return { order, line }
        fallback ??= { order, line }
      }
    }
    return fallback
  }

  function cameraRead(code: string, mode: CameraMode): ActionResult {
    const clean = code.trim().toUpperCase()
    if (!clean) return { ok: false, error: 'Código vazio.' }
    if (mode !== 'entrada' && mode !== 'saida') return { ok: false, error: 'Modo da câmera inválido.' }
    const last = state.device.lastCameraRead
    if (last && last.code === clean && last.mode === mode && now() - last.at < CAMERA_REPEAT_MS) {
      return { ok: true, message: `${clean} já foi lido agora há pouco` }
    }

    const finish = (ok: boolean, message: string): ActionResult => {
      state.device.lastCameraRead = { code: clean, at: now(), mode, ok, message }
      log('camera', `Câmera (${mode === 'entrada' ? 'entrada' : 'saída'}) leu ${clean}: ${message}`)
      reconcile()
      return ok ? { ok: true, message } : { ok: false, error: message }
    }

    const product = state.products.find((candidate) => candidate.sku === clean)
    if (!product) return finish(false, 'código não cadastrado')

    if (mode === 'entrada') {
      product.stock += 1
      addMovement('entrada', product, 1, 'Câmera (entrada)')
      return finish(true, `entrada de 1 ${product.title} (agora ${product.stock})`)
    }

    const target = findLineForExit(product.id)
    if (target) {
      registerPick(target.order, target.line, 1, 'Câmera (saída)')
      const done = target.order.status === 'concluido'
      return finish(true, done ? `pedido #${target.order.id} concluído` : `pedido #${target.order.id}: 1 ${product.title} saiu`)
    }
    if (product.stock === 0) return finish(false, `${product.title} já está com o estoque zerado`)
    product.stock -= 1
    addMovement('saida', product, 1, 'Câmera (saída sem pedido)')
    return finish(true, `saída sem pedido de 1 ${product.title} (agora ${product.stock})`)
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
      color: 'verde',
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
        removedAt: null,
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
    if (line.binId) return { ok: false, error: 'Este item está em um nicho: a saída vem do QR na câmera.' }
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
    if (!Number.isInteger(draft.minStock) || draft.minStock < 0) {
      return { ok: false, error: 'O estoque mínimo precisa ser um número inteiro, zero ou maior.' }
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
    reconcile()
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
    reconcile()
    return { ok: true }
  }

  function resetDemo(): ActionResult {
    const previous = state.leds
    const device = state.device
    state = seedState(now())
    state.device = { ...state.device, ...device, lastCameraRead: null }
    for (const [binId, led] of Object.entries(state.leds)) {
      led.sensor = previous[binId]?.sensor ?? null
      led.confirmed = previous[binId]?.confirmed ?? null
    }
    // Um nicho que está vazio na maquete continua zerado.
    for (const bin of state.bins) {
      const product = binProduct(bin.id)
      if (product && state.leds[bin.id].sensor === false) product.stock = 0
    }
    log('device', 'Dados de demonstração restaurados')
    reconcile()
    return { ok: true }
  }

  function simulatedOnly(run: (simulation: Simulator) => void): ActionResult {
    if (!simulator) return { ok: false, error: 'Disponível apenas com o ESP32 simulado.' }
    run(simulator)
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
      case 'camera/read':
        return cameraRead(action.code, action.mode)
      case 'demo/reset':
        return resetDemo()
      case 'device/sensor': {
        const bin = state.bins.find((candidate) => candidate.id === action.binId)
        if (!bin) return { ok: false, error: 'Esse nicho não existe.' }
        return simulatedOnly((simulation) => simulation.toggleSensor(bin.ledIndex))
      }
      case 'device/power':
        return simulatedOnly((simulation) => simulation.setPower(action.on))
    }
  }

  return {
    state: () => state,
    flags,
    deviceSync,
    deviceOffline,
    cameraPing,
    handle(action: Action): ActionResult {
      const result = run(action)
      publish()
      return result
    },
  }
}

export type Warehouse = ReturnType<typeof createWarehouse>

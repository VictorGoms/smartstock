import { beforeEach, describe, expect, it } from 'vitest'
import { seedState } from '../domain/seed'
import { availableQty, ledPhase } from '../domain/types'
import type { OrderRequest, WarehouseState } from '../domain/types'
import type { DeviceEvent, LedCommand, LedTransport } from '../iot/ledTransport'
import { createWarehouse } from './warehouse'

function fakeTransport() {
  const sent: LedCommand[] = []
  let listener: (event: DeviceEvent) => void = () => {}
  const transport: LedTransport = {
    kind: 'simulado',
    send: (command) => sent.push(command),
    onEvent(next) {
      listener = next
      return () => {}
    },
    close() {},
  }
  const ackAll = () => {
    while (sent.length) {
      const command = sent.shift()!
      listener({ type: 'ack', commandId: command.id, bin: command.bin, color: command.color })
    }
  }
  return { transport, sent, ackAll, emit: (event: DeviceEvent) => listener(event) }
}

function emptyWarehouse() {
  const initial: WarehouseState = seedState(1_000_000)
  initial.orders = []
  const device = fakeTransport()
  const warehouse = createWarehouse({ initial, transport: device.transport, onChange: () => {}, now: () => 2_000_000 })
  device.emit({ type: 'online' })
  return { warehouse, device, state: () => warehouse.state() }
}

const ADDRESS = { name: 'Ana', cep: '01000-000', street: 'Rua A', number: '1', city: 'São Paulo', state: 'SP' }

const order = (lines: OrderRequest['lines']) => ({
  type: 'order/create' as const,
  order: { address: ADDRESS, shipping: 'normal' as const, payment: 'pix' as const, lines },
})

const TENIS = 'esp-tenis' // Nicho 1, 12 unidades
const CANECA = 'cas-caneca' // Nicho 4
const FONE = 'ele-fone' // sem nicho

describe('prateleira', () => {
  it('tem 9 nichos, cada um com um LED próprio', () => {
    const { state } = emptyWarehouse()
    expect(state().bins).toHaveLength(9)
    expect(new Set(state().bins.map((bin) => bin.ledIndex)).size).toBe(9)
  })
})

describe('fluxo do pedido', () => {
  let setup: ReturnType<typeof emptyWarehouse>
  const stock = (id: string) => setup.state().products.find((product) => product.id === id)!

  beforeEach(() => {
    setup = emptyWarehouse()
  })

  it('o primeiro pedido acende verde, e o LED só conta depois da confirmação do dispositivo', () => {
    expect(setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }])).ok).toBe(true)
    expect(setup.device.sent).toMatchObject([{ bin: 'N1', led: 0, action: 'on', color: 'verde' }])
    expect(ledPhase(setup.state().leds.N1)).toBe('pending')

    setup.device.ackAll()
    expect(ledPhase(setup.state().leds.N1)).toBe('on')
  })

  it('a compra só reserva: a baixa no estoque físico acontece na retirada', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 2 }]))
    expect(stock(TENIS).stock).toBe(12)
    expect(availableQty(stock(TENIS), setup.state().orders)).toBe(10)

    setup.device.ackAll()
    setup.device.emit({ type: 'pick', bin: 'N1' })
    expect(stock(TENIS).stock).toBe(11)
    expect(setup.state().movements.at(-1)).toMatchObject({ type: 'saida', productId: TENIS, qty: 1 })
  })

  it('o sensor apaga o LED sem novo comando e conclui o pedido sozinho', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    setup.device.ackAll()
    setup.device.emit({ type: 'pick', bin: 'N1' })

    expect(setup.device.sent).toHaveLength(0)
    expect(ledPhase(setup.state().leds.N1)).toBe('off')
    expect(setup.state().orders[0]).toMatchObject({ status: 'concluido' })
  })

  it('com 2 unidades, o LED acende de novo até a última retirada', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 2 }]))
    setup.device.ackAll()
    setup.device.emit({ type: 'pick', bin: 'N1' })

    expect(setup.state().orders[0].status).toBe('separando')
    expect(setup.device.sent).toMatchObject([{ bin: 'N1', action: 'on' }])
    setup.device.ackAll()

    setup.device.emit({ type: 'pick', bin: 'N1' })
    expect(setup.state().orders[0].status).toBe('concluido')
    expect(stock(TENIS).stock).toBe(10)
  })

  it('sensor acionado com o LED apagado não mexe no estoque nem no pedido', () => {
    setup.device.emit({ type: 'pick', bin: 'N1' })
    expect(stock(TENIS).stock).toBe(12)

    setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    setup.device.emit({ type: 'pick', bin: 'N1' }) // comando enviado, ainda sem confirmação
    expect(setup.state().orders[0].status).toBe('separando')
    expect(stock(TENIS).stock).toBe(12)
  })

  it('recusa quantidade acima do disponível, contando o que já está reservado', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 10 }]))
    const result = setup.warehouse.handle(order([{ productId: TENIS, qty: 3 }]))
    expect(result).toMatchObject({ ok: false })
    expect(setup.state().orders).toHaveLength(1)
  })

  it('dois pedidos no mesmo nicho entram em fila, cada um com sua cor', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    setup.device.ackAll()
    expect(setup.state().leds.N1.confirmed).toBe('verde')
    expect(setup.state().orders[1].color).toBe('azul')

    setup.device.emit({ type: 'pick', bin: 'N1' })
    setup.device.ackAll()
    expect(setup.state().leds.N1).toMatchObject({ confirmed: 'azul', orderId: setup.state().orders[1].id })
  })

  it('com o ESP32 fora do ar nada é enviado, e os LEDs são refeitos quando ele volta', () => {
    setup.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    setup.device.ackAll()
    setup.device.emit({ type: 'offline' })
    expect(ledPhase(setup.state().leds.N1)).toBe('pending')

    setup.warehouse.handle(order([{ productId: CANECA, qty: 1 }]))
    expect(setup.device.sent).toHaveLength(0)

    setup.device.emit({ type: 'online' })
    expect(setup.device.sent.map((command) => command.bin).sort()).toEqual(['N1', 'N4'])
  })

  it('produto sem nicho não acende LED e é separado manualmente', () => {
    setup.warehouse.handle(order([{ productId: FONE, qty: 2 }]))
    expect(setup.device.sent).toHaveLength(0)

    const id = setup.state().orders[0].id
    expect(setup.warehouse.handle({ type: 'order/pickManual', orderId: id, productId: FONE }).ok).toBe(true)
    expect(setup.state().orders[0].status).toBe('concluido')
    expect(stock(FONE).stock).toBe(20)
  })
})

describe('nichos, estoque e produtos', () => {
  it('trocar o produto de um nicho leva junto o que ainda não foi separado', () => {
    const { warehouse, device, state } = emptyWarehouse()
    warehouse.handle(order([{ productId: FONE, qty: 1 }]))
    expect(device.sent).toHaveLength(0)

    warehouse.handle({ type: 'niche/assign', binId: 'N1', productId: FONE })
    expect(state().products.find((p) => p.id === FONE)?.binId).toBe('N1')
    expect(state().products.find((p) => p.id === TENIS)?.binId).toBeNull()
    expect(device.sent).toMatchObject([{ bin: 'N1', action: 'on' }])
  })

  it('a leitura da ESP32-CAM registra uma entrada; código desconhecido não altera nada', () => {
    const { device, state } = emptyWarehouse()
    device.emit({ type: 'camera', code: 'ESP-TENIS' })
    expect(state().products.find((p) => p.id === TENIS)?.stock).toBe(13)
    expect(state().movements.at(-1)).toMatchObject({ type: 'entrada', origin: 'ESP32-CAM' })

    const total = state().movements.length
    device.emit({ type: 'camera', code: 'NAO-EXISTE' })
    expect(state().movements).toHaveLength(total)
  })

  it('não deixa dois produtos no mesmo nicho nem excluir produto em separação', () => {
    const { warehouse, state } = emptyWarehouse()
    const tenis = state().products.find((p) => p.id === TENIS)!

    expect(warehouse.handle({ type: 'product/save', product: { ...tenis, binId: 'N4' } })).toMatchObject({ ok: false })

    warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    expect(warehouse.handle({ type: 'product/delete', id: TENIS })).toMatchObject({ ok: false })
  })
})

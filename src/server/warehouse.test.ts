import { beforeEach, describe, expect, it } from 'vitest'
import { seedState } from '../domain/seed'
import { availableQty, CAMERA_ONLINE_MS, cameraOnline, ledPhase, lineAwaitingQr } from '../domain/types'
import type { LedColor, OrderRequest, WarehouseState } from '../domain/types'
import { ledColorFor } from '../iot/device'
import type { NicheFlags } from '../iot/device'
import { createWarehouse } from './warehouse'

let clock = 2_000_000

/** ESP32 de teste: guarda os sensores e mostra nos LEDs a mesma regra do firmware. */
function setupWarehouse() {
  clock = 2_000_000
  const initial: WarehouseState = seedState(1_000_000)
  initial.orders = []
  const warehouse = createWarehouse({ initial, onChange: () => {}, now: () => clock })
  const sensors = Array.from({ length: 9 }, () => true)
  let flags: NicheFlags[] = warehouse.flags()

  /** Uma sincronização: o ESP32 manda sensores e LEDs e recebe as ordens novas. */
  function sync() {
    clock += 500
    const shown = sensors.map((sensor, index) => ledColorFor(sensor, flags[index]))
    flags = warehouse.deviceSync({ sensors: [...sensors], shown, rssi: -60, uptimeS: 10, freeHeapKb: 180 })
  }
  /** Duas sincronizações: a primeira entrega as ordens, a segunda confirma o que o LED mostra. */
  const settle = () => {
    sync()
    sync()
  }
  const setSensor = (ledIndex: number, present: boolean) => {
    sensors[ledIndex] = present
    sync()
  }

  sync()
  return {
    warehouse,
    sync,
    settle,
    setSensor,
    state: () => warehouse.state(),
    product: (id: string) => warehouse.state().products.find((candidate) => candidate.id === id)!,
    led: (binId: string) => warehouse.state().leds[binId],
  }
}

const ADDRESS = { name: 'Ana', cep: '01000-000', street: 'Rua A', number: '1', city: 'São Paulo', state: 'SP' }

const order = (lines: OrderRequest['lines']) => ({
  type: 'order/create' as const,
  order: { address: ADDRESS, shipping: 'normal' as const, payment: 'pix' as const, lines },
})

const camera = (code: string, mode: 'entrada' | 'saida') => ({ type: 'camera/read' as const, code, mode })

const TENIS = 'esp-tenis' // A1 (N1, LED 0), 12 unidades, mínimo 2
const BRINCO = 'mod-brinco' // C1 (N7, LED 6), 3 unidades, mínimo 2
const FONE = 'ele-fone' // sem nicho

describe('prateleira', () => {
  it('tem 9 nichos, de A1 a C3, cada um com seu LED', () => {
    const { state } = setupWarehouse()
    expect(state().bins.map((bin) => bin.code)).toEqual(['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'])
    expect(new Set(state().bins.map((bin) => bin.ledIndex)).size).toBe(9)
  })

  it('a regra das cores é vermelho > verde > azul', () => {
    const all: NicheFlags = { coleta: true, minimo: true }
    expect(ledColorFor(false, all)).toBe<LedColor>('vermelho')
    expect(ledColorFor(true, all)).toBe<LedColor>('verde')
    expect(ledColorFor(true, { coleta: false, minimo: true })).toBe<LedColor>('azul')
    expect(ledColorFor(null, { coleta: false, minimo: false })).toBeNull()
  })
})

describe('fluxo do pedido', () => {
  let t: ReturnType<typeof setupWarehouse>

  beforeEach(() => {
    t = setupWarehouse()
  })

  it('a compra acende o verde, que só conta como aceso depois que o ESP32 confirma', () => {
    expect(t.warehouse.handle(order([{ productId: TENIS, qty: 1 }])).ok).toBe(true)
    expect(t.warehouse.flags()[0]).toEqual({ coleta: true, minimo: false })
    expect(ledPhase(t.led('N1'))).toBe('pending')

    t.settle()
    expect(t.led('N1').confirmed).toBe('verde')
    expect(ledPhase(t.led('N1'))).toBe('on')
  })

  it('o item sai do nicho: o verde apaga, mas o pedido só conclui com o QR da saída', () => {
    t.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    t.settle()
    t.setSensor(0, false)
    const line = t.state().orders[0].lines[0]
    expect(lineAwaitingQr(line)).toBe(true)
    expect(t.warehouse.flags()[0].coleta).toBe(false)
    expect(t.state().orders[0].status).toBe('separando')

    t.setSensor(0, true) // repôs o item: o verde não volta
    t.settle()
    expect(t.led('N1').confirmed).not.toBe('verde')

    expect(t.warehouse.handle(camera('ESP-TENIS', 'saida'))).toMatchObject({ ok: true })
    expect(t.state().orders[0].status).toBe('concluido')
  })

  it('nicho vazio fica vermelho e zera o estoque; a loja passa a mostrar esgotado', () => {
    t.setSensor(0, false)
    t.settle()
    expect(t.led('N1').confirmed).toBe('vermelho')
    expect(t.product(TENIS).stock).toBe(0)
    expect(availableQty(t.product(TENIS), t.state().orders)).toBe(0)
    expect(t.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))).toMatchObject({ ok: false })
  })

  it('o vermelho ganha do verde quando a última unidade sai do nicho', () => {
    t.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    t.settle()
    t.setSensor(0, false)
    t.settle()
    expect(t.led('N1').confirmed).toBe('vermelho')
    expect(t.state().orders[0].status).toBe('separando')
  })

  it('a compra só reserva: o estoque baixa no QR da saída', () => {
    t.warehouse.handle(order([{ productId: TENIS, qty: 2 }]))
    expect(t.product(TENIS).stock).toBe(12)
    expect(availableQty(t.product(TENIS), t.state().orders)).toBe(10)

    t.warehouse.handle(camera('ESP-TENIS', 'saida'))
    expect(t.product(TENIS).stock).toBe(11)
    expect(t.state().orders[0].status).toBe('separando')
    expect(t.warehouse.flags()[0].coleta).toBe(true) // falta 1 unidade: continua verde

    clock += 5000
    t.warehouse.handle(camera('ESP-TENIS', 'saida'))
    expect(t.product(TENIS).stock).toBe(10)
    expect(t.state().orders[0].status).toBe('concluido')
    expect(t.warehouse.flags()[0].coleta).toBe(false)
  })

  it('o estoque no mínimo acende o azul', () => {
    expect(t.warehouse.flags()[6].minimo).toBe(false) // brinco: 3, mínimo 2
    t.warehouse.handle(order([{ productId: BRINCO, qty: 1 }]))
    t.warehouse.handle(camera('MOD-BRINCO', 'saida'))
    expect(t.product(BRINCO).stock).toBe(2)
    t.settle()
    expect(t.led('N7').confirmed).toBe('azul')
  })

  it('recusa quantidade acima do disponível, contando o que já está reservado', () => {
    t.warehouse.handle(order([{ productId: TENIS, qty: 10 }]))
    expect(t.warehouse.handle(order([{ productId: TENIS, qty: 3 }]))).toMatchObject({ ok: false })
    expect(t.state().orders).toHaveLength(1)
  })

  it('com o ESP32 fora do ar os LEDs ficam sem confirmação, e voltam quando ele sincroniza', () => {
    t.warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    t.settle()
    t.warehouse.deviceOffline()
    expect(t.state().device.online).toBe(false)
    expect(ledPhase(t.led('N1'))).toBe('pending')

    t.settle()
    expect(t.state().device.online).toBe(true)
    expect(ledPhase(t.led('N1'))).toBe('on')
  })

  it('produto sem nicho não acende LED e é separado manualmente', () => {
    t.warehouse.handle(order([{ productId: FONE, qty: 2 }]))
    expect(t.warehouse.flags().some((flag) => flag.coleta)).toBe(false)

    const id = t.state().orders[0].id
    expect(t.warehouse.handle({ type: 'order/pickManual', orderId: id, productId: FONE }).ok).toBe(true)
    expect(t.state().orders[0].status).toBe('concluido')
    expect(t.product(FONE).stock).toBe(20)
  })
})

describe('câmera', () => {
  it('em entrada, cada QR soma 1; o mesmo código seguido é ignorado por 3 s', () => {
    const t = setupWarehouse()
    expect(t.warehouse.handle(camera('ESP-TENIS', 'entrada'))).toMatchObject({ ok: true })
    expect(t.product(TENIS).stock).toBe(13)
    t.warehouse.handle(camera('ESP-TENIS', 'entrada'))
    expect(t.product(TENIS).stock).toBe(13)
    clock += 3500
    t.warehouse.handle(camera('ESP-TENIS', 'entrada'))
    expect(t.product(TENIS).stock).toBe(14)
    expect(t.state().movements.at(-1)).toMatchObject({ type: 'entrada', origin: 'Câmera (entrada)' })
  })

  it('em saída sem pedido, tira 1 do estoque; código desconhecido não altera nada', () => {
    const t = setupWarehouse()
    t.warehouse.handle(camera('ESP-TENIS', 'saida'))
    expect(t.product(TENIS).stock).toBe(11)

    const total = t.state().movements.length
    expect(t.warehouse.handle(camera('NAO-EXISTE', 'entrada'))).toMatchObject({ ok: false })
    expect(t.state().movements).toHaveLength(total)
  })

  it('a CAM avisa o IP; conta como ligada até 40 s sem aviso e só registra no log quando conecta', () => {
    const t = setupWarehouse()
    expect(cameraOnline(t.state().device.camera, clock)).toBe(false)

    t.warehouse.cameraPing('192.168.0.50', -55)
    expect(t.state().device.camera).toEqual({ ip: '192.168.0.50', rssi: -55, lastSeenAt: clock })
    const logs = t.state().log.length
    clock += 15_000
    t.warehouse.cameraPing('192.168.0.50', -56)
    expect(t.state().log).toHaveLength(logs)

    clock += CAMERA_ONLINE_MS
    expect(cameraOnline(t.state().device.camera, clock)).toBe(false)
    t.warehouse.cameraPing('172.20.10.3', -60)
    expect(cameraOnline(t.state().device.camera, clock)).toBe(true)
    expect(t.state().log.at(-1)?.text).toBe('Câmera conectada em 172.20.10.3')
  })
})

describe('nichos, estoque e produtos', () => {
  it('trocar o produto de um nicho leva junto o que ainda não foi separado', () => {
    const { warehouse, state } = setupWarehouse()
    warehouse.handle(order([{ productId: FONE, qty: 1 }]))
    warehouse.handle({ type: 'niche/assign', binId: 'N1', productId: FONE })
    expect(state().products.find((p) => p.id === FONE)?.binId).toBe('N1')
    expect(state().products.find((p) => p.id === TENIS)?.binId).toBeNull()
    expect(warehouse.flags()[0].coleta).toBe(true)
  })

  it('não deixa dois produtos no mesmo nicho, estoque mínimo negativo nem excluir produto em separação', () => {
    const { warehouse, state } = setupWarehouse()
    const tenis = state().products.find((p) => p.id === TENIS)!
    expect(warehouse.handle({ type: 'product/save', product: { ...tenis, binId: 'N4' } })).toMatchObject({ ok: false })
    expect(warehouse.handle({ type: 'product/save', product: { ...tenis, minStock: -1 } })).toMatchObject({ ok: false })

    warehouse.handle(order([{ productId: TENIS, qty: 1 }]))
    expect(warehouse.handle({ type: 'product/delete', id: TENIS })).toMatchObject({ ok: false })
  })
})

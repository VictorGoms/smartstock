import { Hand, Power, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { dispatch, useWarehouse } from '../client/warehouseClient'
import { formatTime, formatUptime } from '../domain/format'
import { SHELF_COLS } from '../domain/seed'
import { ledPhase, lineOpenQty, LOW_STOCK, nicheLabel } from '../domain/types'
import type { Bin, LedColor, LedPhase, LogKind, Order, OrderLine, Product, WarehouseState } from '../domain/types'
import { LED_COLORS } from '../iot/ledTransport'
import { LedDot, ledStyle, ProductImage } from '../ui/common'

const LOG_TONES: Record<LogKind, { tag: string; tone: string }> = {
  http: { tag: 'HTTP', tone: 'text-ink' },
  publish: { tag: 'MQTT', tone: 'text-ink' },
  ack: { tag: 'ACK', tone: 'text-ok' },
  sensor: { tag: 'IR', tone: 'text-warn' },
  camera: { tag: 'CAM', tone: 'text-link' },
  device: { tag: 'ESP', tone: 'text-muted' },
  order: { tag: 'PED', tone: 'text-ok' },
}

function ledText(phase: LedPhase, color: LedColor | null) {
  const name = color ? LED_COLORS[color].label.toLowerCase() : ''
  if (phase === 'on') return `Aceso em ${name}`
  if (phase === 'pending') return `Enviado (${name}), sem confirmação`
  if (phase === 'clearing') return 'Apagando, sem confirmação'
  return 'Apagado'
}

function stockStatus(product: Product | undefined) {
  if (!product) return null
  if (product.stock === 0) return { text: 'Vazio', tone: 'text-danger' }
  if (product.stock <= LOW_STOCK) return { text: 'Estoque baixo', tone: 'text-warn' }
  return null
}

function DeviceStrip({ state }: { state: WarehouseState }) {
  const { device } = state
  const facts = [
    { label: 'Dispositivo', value: device.id },
    { label: 'Sinal', value: device.online && device.rssi !== null ? `${device.rssi} dBm` : '—' },
    { label: 'Último ACK', value: device.lastLatencyMs !== null ? `${device.lastLatencyMs} ms` : '—' },
    { label: 'Ligado há', value: device.online && device.uptimeS !== null ? formatUptime(device.uptimeS) : '—' },
    { label: 'ESP32-CAM', value: device.lastCameraRead ? `leu ${device.lastCameraRead.code}` : 'sem leituras' },
    { label: 'Conexão', value: device.transport === 'simulado' ? 'Simulada' : 'MQTT' },
  ]
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-2.5">
      <p className="flex items-center gap-2 font-medium" role="status">
        <span className={`size-2.5 rounded-full ${device.online ? 'bg-ok' : 'bg-danger'}`} aria-hidden="true" />
        {device.online ? 'Online' : 'Offline'}
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {facts.map((fact) => (
          <div key={fact.label} className="flex gap-1.5">
            <dt className="text-muted">{fact.label}</dt>
            <dd className="font-medium tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {device.transport === 'simulado' && (
        <button
          type="button"
          className="btn ml-auto"
          onClick={() => void dispatch({ type: 'device/power', on: !device.online })}
        >
          <Power className="size-4" aria-hidden="true" />
          {device.online ? 'Simular queda do ESP32' : 'Religar o ESP32'}
        </button>
      )}
    </div>
  )
}

interface BinButtonProps {
  bin: Bin
  state: WarehouseState
  selected: boolean
  onSelect: () => void
}

function SensorStatus({ at, waiting }: { at: number | null; waiting: boolean }) {
  if (waiting) return <span>Sensor aguardando a retirada</span>
  if (!at) return <span>Sensor sem movimento</span>
  return (
    <span key={at} className="sensor-hit -mx-1 rounded-[3px] px-1">
      Retirada às <span className="tabular-nums">{formatTime(at)}</span>
    </span>
  )
}

function BinButton({ bin, state, selected, onSelect }: BinButtonProps) {
  const led = state.leds[bin.id]
  const phase = ledPhase(led)
  const product = state.products.find((candidate) => candidate.binId === bin.id)
  const status = stockStatus(product)
  const shownColor = led.desired ?? led.confirmed
  const description = [
    nicheLabel(bin),
    product ? `${product.title}, ${product.stock} unidades` : 'livre',
    `LED ${ledText(phase, shownColor)}`,
    led.orderId ? `pedido ${led.orderId}` : '',
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <button
      type="button"
      className="bin"
      data-phase={phase}
      data-free={!product}
      aria-pressed={selected}
      aria-label={description}
      style={ledStyle(shownColor)}
      onClick={onSelect}
    >
      <span className="flex items-baseline justify-between gap-1">
        <span className="code text-xl leading-none">{nicheLabel(bin)}</span>
        {status && <span className={`text-xs font-semibold ${status.tone}`}>{status.text}</span>}
        {led.orderId && <span className="font-semibold tabular-nums">#{led.orderId}</span>}
      </span>
      {product ? (
        <span className="mt-1.5 flex items-center gap-2.5">
          <ProductImage src={product.image} alt="" className="size-14 flex-none" />
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm leading-tight">{product.title}</span>
            <span className="text-sm tabular-nums text-muted">{product.stock} em estoque</span>
          </span>
        </span>
      ) : (
        <span className="mt-1.5 text-sm text-muted">Livre</span>
      )}
      <span className="mt-auto flex flex-col pt-1.5 text-xs text-muted">
        <span>LED: {ledText(phase, shownColor)}</span>
        <SensorStatus at={led.lastPickAt} waiting={phase === 'on'} />
      </span>
      <span className="bin-led" />
    </button>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
      {Object.values(LED_COLORS).map((color) => (
        <li key={color.label} className="flex items-center gap-1.5">
          <span className="led-dot" style={{ '--led': color.hex } as CSSProperties} aria-hidden="true" />
          {color.label}
        </li>
      ))}
      <li>O primeiro pedido acende em verde. Pedidos simultâneos recebem outra cor.</li>
    </ul>
  )
}

function BinDetail({ binId, state }: { binId: string | null; state: WarehouseState }) {
  const bin = state.bins.find((candidate) => candidate.id === binId)
  if (!bin) {
    return (
      <section className="border border-line bg-surface p-4">
        <h2 className="font-label text-xl font-semibold">Nicho</h2>
        <p className="mt-1 text-sm text-muted">
          Selecione um nicho na estante para ver o estado dele e simular o sensor de retirada.
        </p>
      </section>
    )
  }

  const led = state.leds[bin.id]
  const phase = ledPhase(led)
  const product = state.products.find((candidate) => candidate.binId === bin.id)
  const canPick = state.device.online && phase === 'on'
  const waiting = state.orders.filter(
    (order) =>
      order.status === 'separando' && order.lines.some((line) => line.binId === bin.id && lineOpenQty(line) > 0),
  )
  const owner = waiting.find((order) => order.id === led.orderId)
  const ownerLine = owner?.lines.find((line) => line.binId === bin.id && lineOpenQty(line) > 0)

  return (
    <section className="border border-line bg-surface p-4" aria-live="polite">
      <h2 className="font-label text-xl font-semibold">{nicheLabel(bin)}</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Produto</dt>
        <dd className="font-medium">{product?.title ?? 'Nenhum'}</dd>
        <dt className="text-muted">Estoque</dt>
        <dd className="font-medium tabular-nums">{product ? `${product.stock} un.` : '—'}</dd>
        <dt className="text-muted">LED</dt>
        <dd className="flex items-center gap-1.5 font-medium">
          {led.desired && <LedDot color={led.desired} />}
          {ledText(phase, led.desired ?? led.confirmed)}
        </dd>
        <dt className="text-muted">Pedido</dt>
        <dd className="font-medium tabular-nums">
          {owner && ownerLine ? `#${owner.id}, retirar ${lineOpenQty(ownerLine)} un.` : '—'}
        </dd>
        {waiting.length > 1 && (
          <>
            <dt className="text-muted">Na fila</dt>
            <dd className="font-medium tabular-nums">
              {waiting
                .slice(1)
                .map((order) => `#${order.id}`)
                .join(', ')}
            </dd>
          </>
        )}
      </dl>
      {state.device.transport === 'simulado' && (
        <>
          <button
            type="button"
            className="btn btn-primary mt-3 w-full"
            disabled={!canPick}
            onClick={() => void dispatch({ type: 'device/sensor', binId: bin.id })}
          >
            <Hand className="size-4" aria-hidden="true" />
            Simular retirada (sensor IR)
          </button>
          {!canPick && (
            <p className="mt-1.5 text-sm text-muted">
              {state.device.online ? 'Sem LED aceso neste nicho.' : 'Com o ESP32 offline o sensor não responde.'}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function PendingLine({
  order,
  line,
  state,
  selected,
  onSelect,
}: {
  order: Order
  line: OrderLine
  state: WarehouseState
  selected: string | null
  onSelect: (binId: string) => void
}) {
  const bin = state.bins.find((candidate) => candidate.id === line.binId)
  const open = lineOpenQty(line)
  return (
    <li className="flex items-center gap-2 text-sm">
      {bin ? (
        <button
          type="button"
          aria-pressed={selected === bin.id}
          className={`code min-h-8 flex-none rounded-[3px] border px-2 transition-colors duration-150 hover:bg-raised ${
            selected === bin.id ? 'border-accent' : 'border-line-strong'
          }`}
          onClick={() => onSelect(bin.id)}
        >
          {nicheLabel(bin)}
        </button>
      ) : (
        <span className="flex-none text-warn">Sem nicho</span>
      )}
      <span className={`min-w-0 flex-1 leading-tight ${open === 0 ? 'text-muted line-through' : ''}`}>
        {line.title} <span className="tabular-nums">× {line.qty}</span>
      </span>
      {!bin && open > 0 && (
        <button
          type="button"
          className="btn min-h-8 flex-none px-2"
          onClick={() => void dispatch({ type: 'order/pickManual', orderId: order.id, productId: line.productId })}
        >
          Separar
        </button>
      )}
    </li>
  )
}

function PendingOrders({
  orders,
  state,
  selected,
  onSelect,
}: {
  orders: Order[]
  state: WarehouseState
  selected: string | null
  onSelect: (binId: string) => void
}) {
  return (
    <section className="border border-line bg-surface p-4">
      <h2 className="font-label text-xl font-semibold">Pendentes de separação ({orders.length})</h2>
      {orders.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          Nenhum pedido agora.{' '}
          <Link to="/" target="_blank" className="link underline underline-offset-2">
            Faça uma compra na loja
          </Link>{' '}
          e veja o nicho acender aqui.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-line">
          {orders.map((order) => (
            <li key={order.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="flex items-center gap-2 font-medium">
                <LedDot color={order.color} />
                <span className="tabular-nums">#{order.id}</span>
                <span className="min-w-0 truncate text-sm font-normal text-muted">{order.address.name}</span>
              </p>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {order.lines.map((line) => (
                  <PendingLine
                    key={line.productId}
                    order={order}
                    line={line}
                    state={state}
                    selected={selected}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function EventLog({ state }: { state: WarehouseState }) {
  const entries = [...state.log].reverse().slice(0, 60)
  return (
    <section aria-labelledby="eventos">
      <h2 id="eventos" className="mb-2 font-label text-xl font-semibold">
        Eventos do dispositivo
      </h2>
      <ol className="h-56 overflow-y-auto border border-line bg-surface p-3 font-mono text-xs leading-relaxed" tabIndex={0}>
        {entries.length === 0 && <li className="text-muted">Aguardando o primeiro evento.</li>}
        {entries.map((entry) => (
          <li key={entry.id} className="grid grid-cols-[auto_2.5rem_1fr] gap-x-3 [&+li]:mt-1">
            <span className="tabular-nums text-muted">{formatTime(entry.at)}</span>
            <span className={`font-semibold ${LOG_TONES[entry.kind].tone}`}>{LOG_TONES[entry.kind].tag}</span>
            <span className="min-w-0 break-all">{entry.text}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function MonitorPage() {
  const state = useWarehouse()
  const [selected, setSelected] = useState<string | null>(null)

  const phases = state.bins.map((bin) => ledPhase(state.leds[bin.id]))
  const pending = state.orders.filter((order) => order.status === 'separando')
  const lit = phases.filter((phase) => phase === 'on').length
  const unconfirmed = phases.filter((phase) => phase === 'pending').length
  const rows = Array.from({ length: Math.ceil(state.bins.length / SHELF_COLS) }, (_, index) =>
    state.bins.slice(index * SHELF_COLS, (index + 1) * SHELF_COLS),
  )

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <h1 className="font-label text-3xl font-semibold tracking-tight">Monitor IoT</h1>
      <DeviceStrip state={state} />

      {!state.device.online && (
        <p className="flex items-start gap-2 border border-danger p-3 text-sm" role="alert">
          <TriangleAlert className="mt-0.5 size-4 flex-none text-danger" aria-hidden="true" />
          O ESP32 está offline. Não dá para saber o estado real dos LEDs, então os nichos aparecem sem confirmação. Os
          comandos são reenviados quando ele voltar.
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="estante">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 id="estante" className="font-label text-xl font-semibold">
                Estante física
              </h2>
              <p className="text-sm tabular-nums text-muted">
                {lit} {lit === 1 ? 'aceso' : 'acesos'} · {unconfirmed} sem confirmação · {state.bins.length} nichos
              </p>
            </div>
            <div className="overflow-x-auto" tabIndex={-1}>
              <div className="rack min-w-[38rem]">
                {rows.map((row) => (
                  <div key={row[0].id} className="rack-row">
                    {row.map((bin) => (
                      <BinButton
                        key={bin.id}
                        bin={bin}
                        state={state}
                        selected={selected === bin.id}
                        onSelect={() => setSelected(selected === bin.id ? null : bin.id)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2">
              <Legend />
            </div>
          </section>
          <EventLog state={state} />
        </div>

        <aside className="flex flex-col gap-4" aria-label="Detalhes da separação">
          <BinDetail binId={selected} state={state} />
          <PendingOrders orders={pending} state={state} selected={selected} onSelect={setSelected} />
        </aside>
      </div>
    </div>
  )
}

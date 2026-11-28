import { Hand, Power, QrCode, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { dispatch, useWarehouse } from '../client/warehouseClient'
import { formatTime, formatUptime } from '../domain/format'
import { SHELF_COLS, SHELF_MIRRORED } from '../domain/seed'
import { cameraOnline, ledPhase, lineAwaitingQr, lineOpenQty, nicheLabel } from '../domain/types'
import type { Bin, BinLed, LedColor, LedPhase, LogKind, Order, OrderLine, Product, WarehouseState } from '../domain/types'
import { LED_COLORS } from '../iot/device'
import { LedDot, ledStyle, ProductImage } from '../ui/common'

const LOG_TONES: Record<LogKind, { tag: string; tone: string }> = {
  http: { tag: 'HTTP', tone: 'text-ink' },
  led: { tag: 'LED', tone: 'text-ink' },
  sensor: { tag: 'IR', tone: 'text-warn' },
  camera: { tag: 'CAM', tone: 'text-link' },
  device: { tag: 'ESP', tone: 'text-muted' },
  order: { tag: 'PED', tone: 'text-ok' },
}

function ledText(phase: LedPhase, color: LedColor | null) {
  const name = color ? LED_COLORS[color].label.toLowerCase() : ''
  if (phase === 'on') return `Aceso em ${name}`
  if (phase === 'pending') return `Deve acender em ${name}, sem confirmação`
  if (phase === 'clearing') return 'Deve apagar, sem confirmação'
  return 'Apagado'
}

function sensorText(led: BinLed) {
  if (led.sensor === null) return 'Sensor sem leitura'
  return led.sensor ? 'Sensor: com produto' : 'Sensor: vazio'
}

function stockStatus(product: Product | undefined) {
  if (!product) return null
  if (product.stock === 0) return { text: 'Zerado', tone: 'text-danger' }
  if (product.stock <= product.minStock) return { text: 'No mínimo', tone: 'text-link' }
  return null
}

/** Itens que já saíram do nicho e esperam o QR da saída. */
function awaitingQr(state: WarehouseState, binId: string) {
  return state.orders.filter(
    (order) => order.status === 'separando' && order.lines.some((line) => line.binId === binId && lineAwaitingQr(line)),
  )
}

function DeviceStrip({ state }: { state: WarehouseState }) {
  const { device } = state
  const camera = device.lastCameraRead
  // O ESP32 manda notícia a cada 5 s, o que já faz esta faixa ser redesenhada.
  const camOnline = cameraOnline(device.camera, Date.now())
  const facts = [
    { label: 'Dispositivo', value: device.id },
    { label: 'Sinal', value: device.online && device.rssi !== null ? `${device.rssi} dBm` : '—' },
    { label: 'Ligado há', value: device.online && device.uptimeS !== null ? formatUptime(device.uptimeS) : '—' },
    { label: 'Última notícia', value: device.lastSeenAt ? formatTime(device.lastSeenAt) : '—' },
    { label: 'Conexão', value: device.transport === 'simulado' ? 'Simulada' : 'Wi-Fi' },
  ]
  return (
    <div className="flex flex-col gap-2 border-y border-line py-2.5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="flex items-center gap-2 font-medium" role="status">
          <span className={`size-2.5 rounded-full ${device.online ? 'bg-ok' : 'bg-danger'}`} aria-hidden="true" />
          {device.online ? 'ESP32 online' : 'ESP32 offline'}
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
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <QrCode className="size-4 flex-none text-muted" aria-hidden="true" />
        <span className="text-muted">Câmera:</span>
        <span className="flex items-center gap-1.5 font-medium">
          <span className={`size-2 rounded-full ${camOnline ? 'bg-ok' : 'bg-danger'}`} aria-hidden="true" />
          {camOnline ? `ligada em ${device.camera?.ip}` : device.camera ? 'sem notícia' : 'ainda não avisou o IP'}
        </span>
        <span className="text-muted" aria-hidden="true">·</span>
        {camera ? (
          <span className={camera.ok ? '' : 'text-danger'}>
            <span className="tabular-nums">{formatTime(camera.at)}</span> · {camera.mode === 'entrada' ? 'entrada' : 'saída'} ·{' '}
            <span className="font-medium">{camera.code}</span>: {camera.message}
          </span>
        ) : (
          <span>nenhuma leitura ainda</span>
        )}
      </p>
    </div>
  )
}

interface BinButtonProps {
  bin: Bin
  state: WarehouseState
  selected: boolean
  onSelect: () => void
}

function BinButton({ bin, state, selected, onSelect }: BinButtonProps) {
  const led = state.leds[bin.id]
  const phase = ledPhase(led)
  const product = state.products.find((candidate) => candidate.binId === bin.id)
  const status = stockStatus(product)
  const shownColor = led.desired ?? led.confirmed
  const qr = awaitingQr(state, bin.id)
  const description = [
    nicheLabel(bin),
    product ? `${product.title}, ${product.stock} unidades` : 'livre',
    `LED ${ledText(phase, shownColor)}`,
    sensorText(led),
    led.orderId ? `pedido ${led.orderId} para coletar` : '',
    qr.length ? `${qr.length} pedido(s) esperando o QR` : '',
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
            <span className="text-sm tabular-nums text-muted">
              {product.stock} em estoque · mín. {product.minStock}
            </span>
          </span>
        </span>
      ) : (
        <span className="mt-1.5 text-sm text-muted">Livre</span>
      )}
      <span className="mt-auto flex flex-col pt-1.5 text-xs text-muted">
        <span>LED: {ledText(phase, shownColor)}</span>
        <span key={led.sensorAt ?? 0} className={led.sensorAt ? 'sensor-hit -mx-1 rounded-[3px] px-1' : ''}>
          {sensorText(led)}
        </span>
        {qr.length > 0 && <span className="font-medium text-warn">Saiu: falta ler o QR</span>}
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
          <span>
            <span className="font-medium text-ink">{color.label}</span>: {color.meaning}
          </span>
        </li>
      ))}
      <li>Se valer mais de uma, a de cima ganha.</li>
    </ul>
  )
}

function BinDetail({ binId, state }: { binId: string | null; state: WarehouseState }) {
  const bin = state.bins.find((candidate) => candidate.id === binId)
  if (!bin) {
    return (
      <section className="border border-line bg-surface p-4">
        <h2 className="font-label text-xl font-semibold">Nicho</h2>
        <p className="mt-1 text-sm text-muted">Selecione um nicho na estante para ver o produto, o sensor e os pedidos dele.</p>
      </section>
    )
  }

  const led = state.leds[bin.id]
  const phase = ledPhase(led)
  const product = state.products.find((candidate) => candidate.binId === bin.id)
  const waiting = state.orders.filter(
    (order) =>
      order.status === 'separando' &&
      order.lines.some((line) => line.binId === bin.id && lineOpenQty(line) > 0 && line.removedAt === null),
  )
  const qr = awaitingQr(state, bin.id)

  return (
    <section className="border border-line bg-surface p-4" aria-live="polite">
      <h2 className="font-label text-xl font-semibold">{nicheLabel(bin)}</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Produto</dt>
        <dd className="font-medium">{product?.title ?? 'Nenhum'}</dd>
        <dt className="text-muted">Estoque</dt>
        <dd className="font-medium tabular-nums">{product ? `${product.stock} un. (mínimo ${product.minStock})` : '—'}</dd>
        <dt className="text-muted">Sensor</dt>
        <dd className="font-medium">{sensorText(led).replace('Sensor: ', '').replace('Sensor ', '')}</dd>
        <dt className="text-muted">LED</dt>
        <dd className="flex items-center gap-1.5 font-medium">
          {led.desired && <LedDot color={led.desired} />}
          {ledText(phase, led.desired ?? led.confirmed)}
        </dd>
        <dt className="text-muted">Para coletar</dt>
        <dd className="font-medium tabular-nums">{waiting.length ? waiting.map((order) => `#${order.id}`).join(', ') : '—'}</dd>
        <dt className="text-muted">Falta o QR</dt>
        <dd className="font-medium tabular-nums">{qr.length ? qr.map((order) => `#${order.id}`).join(', ') : '—'}</dd>
      </dl>
      {state.device.transport === 'simulado' && (
        <>
          <button
            type="button"
            className="btn btn-primary mt-3 w-full"
            disabled={!state.device.online}
            onClick={() => void dispatch({ type: 'device/sensor', binId: bin.id })}
          >
            <Hand className="size-4" aria-hidden="true" />
            {led.sensor === false ? 'Simular: pôr o produto de volta' : 'Simular: tirar o produto do nicho'}
          </button>
          {!state.device.online && <p className="mt-1.5 text-sm text-muted">Com o ESP32 offline o sensor não responde.</p>}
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
        {lineAwaitingQr(line) && <span className="block text-xs font-medium text-warn">Saiu do nicho: falta ler o QR</span>}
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
      <h2 className="font-label text-xl font-semibold">Pedidos em separação ({orders.length})</h2>
      {orders.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          Nenhum pedido agora.{' '}
          <Link to="/" target="_blank" className="link underline underline-offset-2">
            Faça uma compra na loja
          </Link>{' '}
          e veja o nicho acender em verde.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-line">
          {orders.map((order) => (
            <li key={order.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="flex items-center gap-2 font-medium">
                <LedDot color="verde" />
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
      <p className="mt-3 text-sm text-muted">O pedido só conclui quando o QR do item é lido na saída da câmera.</p>
    </section>
  )
}

function EventLog({ state }: { state: WarehouseState }) {
  const entries = [...state.log].reverse().slice(0, 60)
  return (
    <section aria-labelledby="eventos">
      <h2 id="eventos" className="mb-2 font-label text-xl font-semibold">
        Eventos
      </h2>
      <ol className="h-56 overflow-y-auto border border-line bg-surface p-3 font-mono text-xs leading-relaxed" tabIndex={0}>
        {entries.length === 0 && <li className="text-muted">Aguardando o primeiro evento.</li>}
        {entries.map((entry) => (
          <li key={entry.id} className="grid grid-cols-[auto_2.5rem_1fr] gap-x-3 [&+li]:mt-1">
            <span className="tabular-nums text-muted">{formatTime(entry.at)}</span>
            <span className={`font-semibold ${LOG_TONES[entry.kind]?.tone ?? ''}`}>{LOG_TONES[entry.kind]?.tag ?? entry.kind}</span>
            <span className="min-w-0 break-all">{entry.text}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Monta as linhas da estante na mesma posição da maquete (A1 em cima à direita). */
function shelfRows(bins: Bin[]) {
  const ordered = [...bins].sort((a, b) => a.ledIndex - b.ledIndex)
  return Array.from({ length: Math.ceil(ordered.length / SHELF_COLS) }, (_, index) => {
    const row = ordered.slice(index * SHELF_COLS, (index + 1) * SHELF_COLS)
    return SHELF_MIRRORED ? row.reverse() : row
  })
}

export function MonitorPage() {
  const state = useWarehouse()
  const [selected, setSelected] = useState<string | null>(null)

  const phases = state.bins.map((bin) => ledPhase(state.leds[bin.id]))
  const pending = state.orders.filter((order) => order.status === 'separando')
  const lit = phases.filter((phase) => phase === 'on').length
  const unconfirmed = phases.filter((phase) => phase === 'pending' || phase === 'clearing').length
  const rows = shelfRows(state.bins)

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <h1 className="font-label text-3xl font-semibold tracking-tight">Monitor IoT</h1>
      <DeviceStrip state={state} />

      {!state.device.online && (
        <p className="flex items-start gap-2 border border-danger p-3 text-sm" role="alert">
          <TriangleAlert className="mt-0.5 size-4 flex-none text-danger" aria-hidden="true" />
          O ESP32 está offline. Os nichos aparecem com a cor que deveriam ter, mas sem confirmação. Quando ele reconectar
          no Wi-Fi, recebe tudo de novo.
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="estante">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 id="estante" className="font-label text-xl font-semibold">
                Estante física (vista de frente)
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

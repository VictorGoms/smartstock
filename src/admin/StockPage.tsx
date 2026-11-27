import { Camera, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { dispatch, useWarehouse } from '../client/warehouseClient'
import { formatDateTime } from '../domain/format'
import { availableQty, nicheLabel, reservedQty } from '../domain/types'
import type { CameraMode, MovementType, WarehouseState } from '../domain/types'
import { ProductImage } from '../ui/common'

type MovementFilter = 'todos' | MovementType

const FILTERS: { value: MovementFilter; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'saida', label: 'Saídas' },
  { value: 'entrada', label: 'Entradas' },
  { value: 'ajuste', label: 'Ajustes' },
]

const TYPE_LABEL: Record<MovementType, { label: string; tone: string }> = {
  entrada: { label: 'Entrada', tone: 'text-ok' },
  saida: { label: 'Saída', tone: 'text-warn' },
  ajuste: { label: 'Ajuste', tone: 'text-muted' },
}

function EntryForm({ state }: { state: WarehouseState }) {
  const [productId, setProductId] = useState(state.products[0]?.id ?? '')
  const [qty, setQty] = useState('1')
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const product = state.products.find((candidate) => candidate.id === productId)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = await dispatch({ type: 'stock/entry', productId, qty: Number(qty) })
    setMessage(result.ok ? { text: `Entrada de ${qty} un. registrada.`, ok: true } : { text: result.error, ok: false })
  }

  async function readCamera(mode: CameraMode) {
    if (!product) return
    const result = await dispatch({ type: 'camera/read', code: product.sku, mode })
    setMessage(result.ok ? { text: `QR ${product.sku}: ${result.message ?? 'lido'}.`, ok: true } : { text: result.error, ok: false })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border border-line bg-surface p-4">
      <h2 className="font-label text-xl font-semibold">Entrada de estoque</h2>
      <div>
        <label className="label" htmlFor="entrada-produto">Produto</label>
        <select id="entrada-produto" className="field" value={productId} onChange={(event) => setProductId(event.target.value)}>
          {state.products.map((item) => (
            <option key={item.id} value={item.id}>{item.title}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="entrada-qtd">Quantidade</label>
        <input
          id="entrada-qtd"
          className="field"
          type="number"
          min="1"
          step="1"
          value={qty}
          onChange={(event) => setQty(event.target.value)}
        />
      </div>
      <button type="submit" className="btn btn-primary">Registrar entrada</button>
      <div className="border-t border-line pt-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Camera className="size-4" aria-hidden="true" />
          Simular o QR deste produto na câmera
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="btn" disabled={!product} onClick={() => void readCamera('entrada')}>
            Entrada (+1)
          </button>
          <button type="button" className="btn" disabled={!product} onClick={() => void readCamera('saida')}>
            Saída (−1)
          </button>
        </div>
        <p className="mt-1.5 text-sm text-muted">Na saída, o QR conclui o pedido que espera este produto.</p>
      </div>
      {message && (
        <p className={`text-sm ${message.ok ? 'text-ok' : 'text-danger'}`} role="status">{message.text}</p>
      )}
    </form>
  )
}

export function StockPage() {
  const state = useWarehouse()
  const [filter, setFilter] = useState<MovementFilter>('todos')

  const alerts = useMemo(
    () =>
      state.products
        .map((product) => ({ product, available: availableQty(product, state.orders) }))
        .filter(({ product, available }) => available <= product.minStock)
        .sort((a, b) => a.available - b.available),
    [state.products, state.orders],
  )

  const movements = useMemo(
    () =>
      state.movements
        .filter((movement) => filter === 'todos' || movement.type === filter)
        .slice()
        .sort((a, b) => b.at - a.at || b.id - a.id)
        .slice(0, 100),
    [state.movements, filter],
  )

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <h1 className="font-label text-3xl font-semibold tracking-tight">Estoque</h1>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="movimentos">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="movimentos" className="font-label text-xl font-semibold">Entradas e saídas</h2>
            <div className="flex gap-1" role="group" aria-label="Filtrar movimentos">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={filter === item.value}
                  className={`btn ${filter === item.value ? 'border-ink bg-raised' : 'border-line'}`}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto border border-line bg-surface">
            <table className="w-full min-w-[40rem] text-left text-[0.9375rem]">
              <thead className="border-b border-line text-sm text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium">Data</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Tipo</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Produto</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Qtd.</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Origem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">{formatDateTime(movement.at)}</td>
                    <td className={`px-3 py-2 font-medium ${TYPE_LABEL[movement.type].tone}`}>{TYPE_LABEL[movement.type].label}</td>
                    <td className="px-3 py-2 leading-tight">{movement.title}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">
                      {movement.type === 'saida' ? `−${movement.qty}` : movement.qty > 0 ? `+${movement.qty}` : movement.qty}
                    </td>
                    <td className="px-3 py-2 text-muted">{movement.origin}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-muted">Nenhum movimento neste filtro.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="flex flex-col gap-4" aria-label="Alertas e entrada de estoque">
          <section className="border border-line bg-surface p-4" aria-labelledby="alertas">
            <h2 id="alertas" className="flex items-center gap-2 font-label text-xl font-semibold">
              <TriangleAlert className="size-4 text-warn" aria-hidden="true" />
              No estoque mínimo ({alerts.length})
            </h2>
            {alerts.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Todos os produtos estão acima do estoque mínimo.</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-line">
                {alerts.map(({ product, available }) => {
                  const bin = state.bins.find((candidate) => candidate.id === product.binId)
                  const reserved = reservedQty(state.orders, product.id)
                  return (
                    <li key={product.id} className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
                      <ProductImage src={product.image} alt="" className="size-10 flex-none" />
                      <span className="min-w-0 flex-1 text-sm leading-tight">
                        {product.title}
                        <span className="block text-muted">
                          {bin ? nicheLabel(bin) : 'Sem nicho'} · mínimo {product.minStock}
                          {reserved > 0 && ` · ${reserved} reservado(s)`}
                        </span>
                      </span>
                      <span className={`flex-none font-semibold tabular-nums ${available === 0 ? 'text-danger' : 'text-warn'}`}>
                        {available}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            <Link to="/admin/produtos" className="link mt-2 inline-block text-sm">Editar produtos</Link>
          </section>
          <EntryForm state={state} />
        </aside>
      </div>
    </div>
  )
}

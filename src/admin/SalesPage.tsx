import { ChevronDown } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { useWarehouse } from '../client/warehouseClient'
import { formatBRL, formatDateTime } from '../domain/format'
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS } from '../domain/pricing'
import { lineOpenQty, nicheLabel } from '../domain/types'
import type { WarehouseState } from '../domain/types'
import { ProductImage } from '../ui/common'

type View = 'itens' | 'pedidos'

const statusTone = (done: boolean) => (done ? 'text-ok' : 'text-warn')

function SoldItems({ state }: { state: WarehouseState }) {
  const rows = useMemo(
    () =>
      state.orders
        .flatMap((order) => order.lines.map((line) => ({ order, line })))
        .sort((a, b) => b.order.createdAt - a.order.createdAt),
    [state.orders],
  )
  const niche = (binId: string | null) => {
    const bin = state.bins.find((candidate) => candidate.id === binId)
    return bin ? nicheLabel(bin) : 'Sem nicho'
  }

  return (
    <div className="overflow-x-auto border border-line bg-surface">
      <table className="w-full min-w-[54rem] text-left text-[0.9375rem]">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-medium">Item</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Qtd.</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Valor</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Comprador</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Pedido</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Nicho</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Situação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ order, line }) => {
            const open = lineOpenQty(line)
            return (
              <tr key={`${order.id}-${line.productId}`}>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-3">
                    <ProductImage src={line.image} alt="" className="size-11 flex-none" />
                    <span className="min-w-0 leading-tight">{line.title}</span>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{line.qty}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatBRL(line.unitPriceCents * line.qty)}</td>
                <td className="px-3 py-2">{order.address.name}</td>
                <td className="px-3 py-2 tabular-nums">
                  #{order.id}
                  <span className="block text-sm text-muted">{formatDateTime(order.createdAt)}</span>
                </td>
                <td className="code px-3 py-2 text-base">{niche(line.binId)}</td>
                <td className={`px-3 py-2 font-medium ${statusTone(open === 0)}`}>
                  {open === 0 ? 'Saiu do estoque' : `Aguardando retirada (${line.pickedQty}/${line.qty})`}
                  {line.pickedAt && (
                    <span className="block text-sm font-normal tabular-nums text-muted">{formatDateTime(line.pickedAt)}</span>
                  )}
                </td>
              </tr>
            )
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-8 text-center text-muted">Nenhuma venda ainda.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function Orders({ state }: { state: WarehouseState }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const orders = useMemo(() => [...state.orders].sort((a, b) => b.createdAt - a.createdAt), [state.orders])

  return (
    <div className="overflow-x-auto border border-line bg-surface">
      <table className="w-full min-w-[52rem] text-left text-[0.9375rem]">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-medium">Pedido</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Data</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Comprador</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Pagamento</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Situação</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
            <th scope="col" className="w-12 px-3 py-2.5"><span className="sr-only">Detalhes</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orders.map((order) => {
            const open = expanded === order.id
            const done = order.status === 'concluido'
            return (
              <Fragment key={order.id}>
                <tr>
                  <td className="px-3 py-2 font-medium tabular-nums">#{order.id}</td>
                  <td className="px-3 py-2 tabular-nums text-muted">{formatDateTime(order.createdAt)}</td>
                  <td className="px-3 py-2">{order.address.name}</td>
                  <td className="px-3 py-2 text-muted">{PAYMENT_OPTIONS[order.payment].label}</td>
                  <td className={`px-3 py-2 font-medium ${statusTone(done)}`}>{done ? 'Separado' : 'Pendente de separação'}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{formatBRL(order.totalCents)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <button
                      type="button"
                      className="btn size-9 min-h-0 p-0"
                      aria-expanded={open}
                      aria-label={`${open ? 'Ocultar' : 'Ver'} detalhes do pedido ${order.id}`}
                      onClick={() => setExpanded(open ? null : order.id)}
                    >
                      <ChevronDown className={`size-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                {open && (
                  <tr className="bg-ground">
                    <td colSpan={7} className="px-3 py-2.5">
                      <ul className="flex flex-col gap-1 text-sm">
                        {order.lines.map((line) => (
                          <li key={line.productId} className="flex justify-between gap-4">
                            <span>{line.title} <span className="tabular-nums text-muted">× {line.qty}</span></span>
                            <span className="tabular-nums">{formatBRL(line.unitPriceCents * line.qty)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-sm text-muted">
                        Entrega {SHIPPING_OPTIONS[order.shipping].label.toLowerCase()} para {order.address.street}, {order.address.number}, {order.address.city} - {order.address.state}
                      </p>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function SalesPage() {
  const state = useWarehouse()
  const [view, setView] = useState<View>('itens')

  const revenue = state.orders.reduce((sum, order) => sum + order.totalCents, 0)
  const lines = state.orders.flatMap((order) => order.lines)
  const sold = lines.reduce((sum, line) => sum + line.qty, 0)
  const out = lines.reduce((sum, line) => sum + line.pickedQty, 0)
  const pending = state.orders.filter((order) => order.status === 'separando').length

  const stats = [
    { label: 'Faturamento', value: formatBRL(revenue) },
    { label: 'Pedidos', value: String(state.orders.length) },
    { label: 'Itens vendidos', value: String(sold) },
    { label: 'Itens que já saíram', value: String(out) },
    { label: 'Pedidos pendentes', value: String(pending) },
  ]

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-label text-3xl font-semibold tracking-tight">Vendas</h1>
        <div className="flex gap-1" role="group" aria-label="Ver por">
          {([['itens', 'Itens vendidos'], ['pedidos', 'Pedidos']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              className={`btn ${view === value ? 'border-ink bg-raised' : 'border-line'}`}
              onClick={() => setView(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-2 border border-line bg-surface sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="border-b border-r border-line p-3 last:border-r-0 lg:border-b-0">
            <dt className="text-sm text-muted">{stat.label}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {view === 'itens' ? <SoldItems state={state} /> : <Orders state={state} />}
    </div>
  )
}

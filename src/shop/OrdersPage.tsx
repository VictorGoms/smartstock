import { Package } from 'lucide-react'
import { Link } from 'react-router'
import { formatBRL, formatDateTime } from '../domain/format'
import { ProductImage } from '../ui/common'
import { myOrderIds, useShop } from './ShopContext'

export function OrdersPage() {
  const { state } = useShop()
  const ids = new Set(myOrderIds())
  const orders = state.orders.filter((order) => ids.has(order.id)).sort((a, b) => b.createdAt - a.createdAt)

  if (orders.length === 0) {
    return (
      <div className="card mx-auto max-w-xl p-10 text-center">
        <Package className="mx-auto size-12 text-muted" aria-hidden="true" />
        <h1 className="mt-3 text-2xl font-semibold">Você ainda não tem pedidos</h1>
        <p className="mt-1 text-muted">Quando fizer uma compra, ela aparece aqui.</p>
        <Link to="/" className="btn btn-primary mt-5 min-h-11">Começar a comprar</Link>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <h1 className="text-2xl font-semibold">Meus pedidos</h1>
      <ul className="flex flex-col gap-3">
        {orders.map((order) => {
          const done = order.status === 'concluido'
          return (
            <li key={order.id} className="card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="font-semibold">Pedido #{order.id}</p>
                <p className="text-sm text-muted">{formatDateTime(order.createdAt)}</p>
                <p className="font-semibold tabular-nums">{formatBRL(order.totalCents)}</p>
              </div>
              <p className={`mt-1 text-sm font-semibold ${done ? 'text-ok' : 'text-link'}`}>
                {done ? 'Pronto para envio' : 'Em separação'}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <ul className="flex flex-wrap gap-2">
                  {order.lines.map((line) => (
                    <li key={line.productId}>
                      <ProductImage src={line.image} alt={line.title} className="size-14" />
                    </li>
                  ))}
                </ul>
                <Link to={`/pedidos/${order.id}`} className="btn">Ver detalhes</Link>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

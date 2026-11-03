import { Check, CheckCircle2 } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { formatBRL, formatDateTime } from '../domain/format'
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS } from '../domain/pricing'
import type { Order } from '../domain/types'
import { ProductImage } from '../ui/common'
import { useShop } from './ShopContext'

function Timeline({ order }: { order: Order }) {
  const done = order.status === 'concluido'
  const steps = [
    { label: 'Pedido recebido', detail: formatDateTime(order.createdAt), complete: true, current: false },
    { label: 'Em separação', detail: done ? 'Concluída' : 'Estamos preparando seus itens', complete: done, current: !done },
    { label: 'Pronto para envio', detail: done && order.completedAt ? formatDateTime(order.completedAt) : 'Próxima etapa', complete: done, current: false },
  ]
  return (
    <ol className="grid gap-3 sm:grid-cols-3" aria-live="polite">
      {steps.map((step) => (
        <li key={step.label} className="flex items-start gap-2.5">
          <span
            className={`flex size-6 flex-none items-center justify-center rounded-full ${
              step.complete ? 'bg-deal text-white' : step.current ? 'border-2 border-link' : 'border-2 border-line'
            }`}
          >
            {step.complete && <Check className="size-4" aria-hidden="true" />}
          </span>
          <span className="leading-tight">
            <span className="block font-semibold">
              {step.label}
              {step.complete && <span className="sr-only"> (concluído)</span>}
              {step.current && <span className="sr-only"> (etapa atual)</span>}
            </span>
            <span className="block text-sm text-muted">{step.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function OrderPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { state } = useShop()
  const order = state.orders.find((candidate) => candidate.id === id)

  if (!order) {
    return (
      <div className="card mx-auto max-w-xl p-10 text-center">
        <h1 className="text-xl font-semibold">Não encontramos este pedido.</h1>
        <Link to="/pedidos" className="btn btn-primary mt-4">Ver meus pedidos</Link>
      </div>
    )
  }

  const subtotal = order.totalCents - order.shippingCents

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      {params.has('novo') && (
        <section className="card flex items-center gap-3 p-4">
          <CheckCircle2 className="size-9 flex-none text-deal" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-semibold">Compra confirmada!</h1>
            <p className="text-muted">Obrigado, {order.address.name}. Já estamos cuidando do seu pedido.</p>
          </div>
        </section>
      )}

      <section className="card p-4" aria-labelledby="situacao">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="situacao" className="text-xl font-semibold">Pedido #{order.id}</h2>
          <p className="text-sm text-muted">{SHIPPING_OPTIONS[order.shipping].eta}</p>
        </div>
        <Timeline order={order} />
      </section>

      <section className="card p-4" aria-labelledby="itens-pedido">
        <h2 id="itens-pedido" className="text-lg font-semibold">Itens do pedido</h2>
        <ul className="mt-2 divide-y divide-line">
          {order.lines.map((line) => (
            <li key={line.productId} className="flex items-center gap-3 py-2.5">
              <ProductImage src={line.image} alt="" className="size-16 flex-none" />
              <span className="min-w-0 flex-1 leading-snug">
                <Link to={`/produto/${line.productId}`} className="hover:text-link">{line.title}</Link>
                <span className="block text-sm text-muted">Quantidade: {line.qty}</span>
              </span>
              <span className="font-semibold tabular-nums">{formatBRL(line.unitPriceCents * line.qty)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="card p-4" aria-labelledby="endereco">
          <h2 id="endereco" className="text-lg font-semibold">Entrega</h2>
          <address className="mt-1 text-[0.9375rem] not-italic leading-relaxed">
            {order.address.name}<br />
            {order.address.street}, {order.address.number}<br />
            {order.address.city} - {order.address.state}, {order.address.cep}
          </address>
          <p className="mt-1 text-sm text-muted">Frete {SHIPPING_OPTIONS[order.shipping].label.toLowerCase()}</p>
        </section>
        <section className="card p-4" aria-labelledby="pagamento">
          <h2 id="pagamento" className="text-lg font-semibold">Pagamento</h2>
          <p className="mt-1 text-[0.9375rem]">{PAYMENT_OPTIONS[order.payment].label} (simulado)</p>
          <dl className="mt-2 flex flex-col gap-1">
            <div className="flex justify-between">
              <dt className="text-muted">Produtos</dt>
              <dd className="tabular-nums">{formatBRL(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Frete</dt>
              <dd className="tabular-nums">{order.shippingCents === 0 ? 'Grátis' : formatBRL(order.shippingCents)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatBRL(order.totalCents)}</dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link to="/busca" className="btn btn-primary min-h-11">Continuar comprando</Link>
        <Link to="/pedidos" className="btn min-h-11">Ver meus pedidos</Link>
      </div>
    </div>
  )
}

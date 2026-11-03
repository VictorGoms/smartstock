import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { dispatch } from '../client/warehouseClient'
import { formatBRL } from '../domain/format'
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS, shippingCost } from '../domain/pricing'
import type { Address, PaymentMethod, ShippingMethod } from '../domain/types'
import { ProductImage } from '../ui/common'
import { rememberOrder, useShop } from './ShopContext'

const DEMO_ADDRESS: Address = {
  name: 'Cliente de Demonstração',
  cep: '01000-000',
  street: 'Rua das Flores',
  number: '100',
  city: 'São Paulo',
  state: 'SP',
}

const ADDRESS_FIELDS: { key: keyof Address; label: string; autoComplete: string; className: string; maxLength?: number }[] = [
  { key: 'name', label: 'Nome completo', autoComplete: 'name', className: 'sm:col-span-6' },
  { key: 'cep', label: 'CEP', autoComplete: 'postal-code', className: 'sm:col-span-2', maxLength: 9 },
  { key: 'street', label: 'Rua', autoComplete: 'address-line1', className: 'sm:col-span-3' },
  { key: 'number', label: 'Número', autoComplete: 'address-line2', className: 'sm:col-span-1' },
  { key: 'city', label: 'Cidade', autoComplete: 'address-level2', className: 'sm:col-span-5' },
  { key: 'state', label: 'UF', autoComplete: 'address-level1', className: 'sm:col-span-1', maxLength: 2 },
]

export function CheckoutPage() {
  const { cart } = useShop()
  const navigate = useNavigate()
  const [address, setAddress] = useState(DEMO_ADDRESS)
  const [shipping, setShipping] = useState<ShippingMethod>('normal')
  const [payment, setPayment] = useState<PaymentMethod>('pix')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const lines = cart.lines.filter((line) => line.qty > 0)
  const shippingCents = shippingCost(shipping, cart.subtotalCents)

  if (lines.length === 0) {
    return (
      <div className="card mx-auto max-w-xl p-10 text-center">
        <h1 className="text-2xl font-semibold">Seu carrinho está vazio</h1>
        <Link to="/busca" className="btn btn-primary mt-5 min-h-11">Ver produtos</Link>
      </div>
    )
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    const result = await dispatch({
      type: 'order/create',
      order: {
        address,
        shipping,
        payment,
        lines: lines.map((line) => ({ productId: line.product.id, qty: line.qty })),
      },
    })
    setSending(false)
    if (!result.ok || !result.orderId) {
      setError(result.ok ? 'Não foi possível concluir o pedido.' : result.error)
      return
    }
    rememberOrder(result.orderId)
    navigate(`/pedidos/${result.orderId}?novo=1`, { replace: true })
    cart.clear()
  }

  return (
    <form onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <h1 className="text-2xl font-semibold">Finalizar compra</h1>

        <section className="card p-4" aria-labelledby="entrega">
          <h2 id="entrega" className="text-lg font-semibold">1. Endereço de entrega</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-6">
            {ADDRESS_FIELDS.map((field) => (
              <div key={field.key} className={field.className}>
                <label className="label" htmlFor={`endereco-${field.key}`}>{field.label}</label>
                <input
                  id={`endereco-${field.key}`}
                  className="field"
                  autoComplete={field.autoComplete}
                  maxLength={field.maxLength}
                  required
                  value={address[field.key]}
                  onChange={(event) => setAddress({ ...address, [field.key]: event.target.value })}
                />
              </div>
            ))}
          </div>
        </section>

        <fieldset className="card p-4">
          <legend className="float-left mb-3 w-full text-lg font-semibold">2. Forma de entrega</legend>
          <div className="clear-both grid gap-2 sm:grid-cols-2">
            {(Object.keys(SHIPPING_OPTIONS) as ShippingMethod[]).map((method) => {
              const cost = shippingCost(method, cart.subtotalCents)
              return (
                <label
                  key={method}
                  className={`flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3 transition-colors duration-150 ${
                    shipping === method ? 'border-link bg-raised' : 'border-line hover:bg-raised'
                  }`}
                >
                  <input
                    type="radio"
                    name="entrega"
                    className="mt-1 accent-[var(--brand)]"
                    checked={shipping === method}
                    onChange={() => setShipping(method)}
                  />
                  <span className="flex-1">
                    <span className="block font-medium">{SHIPPING_OPTIONS[method].label}</span>
                    <span className="block text-sm text-muted">{SHIPPING_OPTIONS[method].eta}</span>
                  </span>
                  <span className={`font-semibold tabular-nums ${cost === 0 ? 'text-deal' : ''}`}>
                    {cost === 0 ? 'Grátis' : formatBRL(cost)}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <fieldset className="card p-4">
          <legend className="float-left mb-3 w-full text-lg font-semibold">3. Forma de pagamento</legend>
          <div className="clear-both grid gap-2 sm:grid-cols-3">
            {(Object.keys(PAYMENT_OPTIONS) as PaymentMethod[]).map((method) => (
              <label
                key={method}
                className={`flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3 transition-colors duration-150 ${
                  payment === method ? 'border-link bg-raised' : 'border-line hover:bg-raised'
                }`}
              >
                <input
                  type="radio"
                  name="pagamento"
                  className="mt-1 accent-[var(--brand)]"
                  checked={payment === method}
                  onChange={() => setPayment(method)}
                />
                <span>
                  <span className="block font-medium">{PAYMENT_OPTIONS[method].label}</span>
                  <span className="block text-sm text-muted">{PAYMENT_OPTIONS[method].detail}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-muted">
            Pagamento simulado: este site é uma demonstração, não pede dados de cartão e não cobra nenhum valor.
          </p>
        </fieldset>

        <section className="card p-4" aria-labelledby="itens">
          <h2 id="itens" className="text-lg font-semibold">4. Revise seus itens</h2>
          <ul className="mt-2 divide-y divide-line">
            {lines.map(({ product, qty }) => (
              <li key={product.id} className="flex items-center gap-3 py-2">
                <ProductImage src={product.image} alt="" className="size-14 flex-none" />
                <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">
                  {product.title}
                  <span className="block text-sm text-muted">Quantidade: {qty}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatBRL(product.priceCents * qty)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="card flex flex-col gap-3 p-4 lg:sticky lg:top-32" aria-label="Resumo da compra">
        <h2 className="text-lg font-semibold">Resumo da compra</h2>
        <dl className="flex flex-col gap-1.5">
          <div className="flex justify-between">
            <dt className="text-muted">Produtos ({cart.count})</dt>
            <dd className="tabular-nums">{formatBRL(cart.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Frete</dt>
            <dd className={`tabular-nums ${shippingCents === 0 ? 'font-semibold text-deal' : ''}`}>
              {shippingCents === 0 ? 'Grátis' : formatBRL(shippingCents)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-line pt-2 text-xl font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatBRL(cart.subtotalCents + shippingCents)}</dd>
          </div>
        </dl>
        {error && (
          <p className="text-sm text-danger" role="alert">{error}</p>
        )}
        <button type="submit" className="btn btn-primary min-h-12 text-base" disabled={sending}>
          {sending ? 'Finalizando…' : 'Finalizar compra'}
        </button>
      </aside>
    </form>
  )
}

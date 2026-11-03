import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { formatBRL } from '../domain/format'
import { FREE_SHIPPING_CENTS, hasFreeShipping, shippingCost } from '../domain/pricing'
import { ProductImage } from '../ui/common'
import { useShop } from './ShopContext'

export function CartPage() {
  const { cart } = useShop()
  const blocked = cart.lines.some((line) => line.qty === 0)
  const shipping = shippingCost('normal', cart.subtotalCents)

  if (cart.lines.length === 0) {
    return (
      <div className="card mx-auto max-w-xl p-10 text-center">
        <ShoppingCart className="mx-auto size-12 text-muted" aria-hidden="true" />
        <h1 className="mt-3 text-2xl font-semibold">Seu carrinho está vazio</h1>
        <p className="mt-1 text-muted">Que tal dar uma olhada nas ofertas de hoje?</p>
        <Link to="/busca?oferta=1" className="btn btn-primary mt-5 min-h-11">Ver ofertas do dia</Link>
      </div>
    )
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="card p-4" aria-labelledby="carrinho">
        <h1 id="carrinho" className="text-2xl font-semibold">Carrinho</h1>
        <ul className="mt-2 divide-y divide-line">
          {cart.lines.map(({ product, qty, available }) => (
            <li key={product.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
              <Link to={`/produto/${product.id}`} tabIndex={-1} aria-hidden="true">
                <ProductImage src={product.image} alt="" className="aspect-square w-full" />
              </Link>
              <div className="min-w-0">
                <Link to={`/produto/${product.id}`} className="font-medium leading-snug hover:text-link">
                  {product.title}
                </Link>
                {qty === 0 ? (
                  <p className="mt-1 text-sm font-medium text-danger">Este produto esgotou. Remova-o para continuar.</p>
                ) : (
                  <p className="mt-1 text-sm text-ok">Em estoque</p>
                )}
                <div className="mt-2 flex items-center gap-1">
                  <button
                    type="button"
                    className="btn size-9 min-h-0 p-0"
                    aria-label={`Tirar uma unidade de ${product.title}`}
                    onClick={() => cart.setQuantity(product.id, qty - 1)}
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span className="w-8 text-center font-semibold tabular-nums" aria-live="polite">{qty}</span>
                  <button
                    type="button"
                    className="btn size-9 min-h-0 p-0"
                    aria-label={`Adicionar uma unidade de ${product.title}`}
                    disabled={qty >= available}
                    onClick={() => cart.setQuantity(product.id, qty + 1)}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="link ml-3 inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-sm"
                    onClick={() => cart.setQuantity(product.id, 0)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Excluir
                  </button>
                </div>
              </div>
              <p className="col-start-2 text-lg font-semibold tabular-nums sm:col-start-3 sm:text-right">
                {formatBRL(product.priceCents * qty)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <aside className="card flex flex-col gap-3 p-4 lg:sticky lg:top-32" aria-label="Resumo da compra">
        <h2 className="text-lg font-semibold">Resumo da compra</h2>
        <dl className="flex flex-col gap-1.5">
          <div className="flex justify-between">
            <dt className="text-muted">Produtos ({cart.count})</dt>
            <dd className="tabular-nums">{formatBRL(cart.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Frete</dt>
            <dd className={`tabular-nums ${shipping === 0 ? 'font-semibold text-deal' : ''}`}>
              {shipping === 0 ? 'Grátis' : formatBRL(shipping)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-line pt-2 text-xl font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatBRL(cart.subtotalCents + shipping)}</dd>
          </div>
        </dl>
        {!hasFreeShipping(cart.subtotalCents) && (
          <p className="text-sm text-muted">
            Faltam {formatBRL(FREE_SHIPPING_CENTS - cart.subtotalCents)} para ganhar frete grátis.
          </p>
        )}
        {blocked || cart.count === 0 ? (
          <button type="button" className="btn btn-primary min-h-12 text-base" disabled>
            Continuar a compra
          </button>
        ) : (
          <Link to="/checkout" className="btn btn-primary min-h-12 text-base">
            Continuar a compra
          </Link>
        )}
        <Link to="/busca" className="link text-center text-sm font-medium">Continuar comprando</Link>
      </aside>
    </div>
  )
}

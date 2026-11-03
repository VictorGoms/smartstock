import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { formatBRL, formatCount, formatRating, splitBRL } from '../domain/format'
import { discountPercent, hasFreeShipping, installments } from '../domain/pricing'
import { availableQty } from '../domain/types'
import type { Product } from '../domain/types'
import { ProductImage } from '../ui/common'
import { useShop } from './ShopContext'

export function Price({ cents, className }: { cents: number; className?: string }) {
  const { whole, decimals } = splitBRL(cents)
  return (
    <span className={`inline-flex items-start font-medium tabular-nums ${className ?? ''}`} aria-label={formatBRL(cents)}>
      <span className="mr-0.5 mt-[0.22em] text-[0.55em] leading-none" aria-hidden="true">R$</span>
      <span className="leading-none" aria-hidden="true">{whole}</span>
      <span className="ml-0.5 mt-[0.22em] text-[0.55em] leading-none" aria-hidden="true">{decimals}</span>
    </span>
  )
}

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span
      className={`stars ${className ?? ''}`}
      style={{ '--fill': `${(rating / 5) * 100}%` } as CSSProperties}
      role="img"
      aria-label={`Avaliação ${formatRating(rating)} de 5`}
    />
  )
}

export function Installments({ cents, className }: { cents: number; className?: string }) {
  const plan = installments(cents)
  if (!plan) return null
  return (
    <p className={`text-ink ${className ?? ''}`}>
      em <span className="text-deal">{plan.times}x {formatBRL(plan.each)} sem juros</span>
    </p>
  )
}

export function ProductCard({ product }: { product: Product }) {
  const { state, cart, notify } = useShop()
  const available = availableQty(product, state.orders)
  const remaining = available - cart.quantityOf(product.id)
  const discount = discountPercent(product)
  const url = `/produto/${product.id}`

  return (
    <article className="card flex flex-col overflow-hidden transition-shadow duration-200 hover:shadow-md">
      <Link to={url} tabIndex={-1} aria-hidden="true" className="block p-3">
        <ProductImage src={product.image} alt="" className={`aspect-square w-full ${available === 0 ? 'opacity-50' : ''}`} />
      </Link>
      <div className="flex flex-1 flex-col gap-1 border-t border-line p-3">
        <h3 className="text-[0.9375rem] leading-snug">
          <Link to={url} className="line-clamp-2 hover:text-link">
            {product.title}
          </Link>
        </h3>
        {product.reviewCount > 0 && (
          <p className="flex items-center gap-1.5 text-sm">
            <Stars rating={product.rating} className="text-[0.8125rem]" />
            <span className="tabular-nums text-muted">({formatCount(product.reviewCount)})</span>
          </p>
        )}
        <div className="mt-1 min-h-5 text-sm text-muted line-through">
          {discount > 0 && product.listPriceCents && formatBRL(product.listPriceCents)}
        </div>
        <p className="flex flex-wrap items-center gap-x-2">
          <Price cents={product.priceCents} className="text-2xl" />
          {discount > 0 && <span className="text-sm font-semibold text-deal">{discount}% OFF</span>}
        </p>
        <Installments cents={product.priceCents} className="text-sm" />
        {hasFreeShipping(product.priceCents) && <p className="text-sm font-semibold text-deal">Frete grátis</p>}
        <button
          type="button"
          className="btn mt-auto w-full"
          style={{ marginTop: 'auto' }}
          disabled={remaining <= 0}
          aria-label={`Adicionar ${product.title} ao carrinho`}
          onClick={() => {
            cart.add(product.id)
            notify('Produto adicionado ao carrinho.')
          }}
        >
          {available === 0 ? 'Indisponível' : remaining <= 0 ? 'Todas no carrinho' : 'Adicionar ao carrinho'}
        </button>
      </div>
    </article>
  )
}

export function ProductRow({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  )
}

/** Produtos com nicho vêm primeiro: comprá-los é o que aciona o restante do sistema. */
export const byRelevance = (a: Product, b: Product) =>
  Number(Boolean(b.binId)) - Number(Boolean(a.binId)) || b.soldCount - a.soldCount

import { Check, RotateCcw, ShieldCheck, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { formatBRL, formatCount, formatRating } from '../domain/format'
import { discountPercent, FREE_SHIPPING_CENTS, hasFreeShipping, SHIPPING_OPTIONS } from '../domain/pricing'
import { ratingBreakdown, reviewsFor } from '../domain/reviews'
import { availableQty, LOW_STOCK } from '../domain/types'
import type { Product } from '../domain/types'
import { ProductImage } from '../ui/common'
import { Installments, Price, ProductRow, Stars } from './ProductCard'
import { useShop } from './ShopContext'

const MAX_SELECT = 10

function BuyBox({ product }: { product: Product }) {
  const { state, cart, notify } = useShop()
  const navigate = useNavigate()
  const [qty, setQty] = useState(1)
  const available = availableQty(product, state.orders)
  const remaining = available - cart.quantityOf(product.id)
  const options = Math.min(remaining, MAX_SELECT)
  const chosen = Math.min(qty, Math.max(options, 1))
  const free = hasFreeShipping(product.priceCents)

  return (
    <aside className="card flex flex-col gap-3 p-4" aria-label="Comprar">
      <div>
        <Price cents={product.priceCents} className="text-3xl" />
        <Installments cents={product.priceCents} className="mt-1 text-sm" />
      </div>

      <div className="flex gap-2.5 text-sm">
        <Truck className="size-5 flex-none text-deal" aria-hidden="true" />
        <p>
          {free ? (
            <span className="font-semibold text-deal">Frete grátis</span>
          ) : (
            <>
              <span className="font-semibold">Frete de {formatBRL(SHIPPING_OPTIONS.normal.cents)}</span>
              <span className="block text-muted">Grátis em compras acima de {formatBRL(FREE_SHIPPING_CENTS)}</span>
            </>
          )}
          <span className="block text-muted">{SHIPPING_OPTIONS.normal.eta}</span>
        </p>
      </div>

      {available === 0 ? (
        <p className="text-lg font-semibold text-danger">Produto indisponível</p>
      ) : (
        <p className={`font-semibold ${available <= LOW_STOCK ? 'text-warn' : 'text-ok'}`}>
          {available <= LOW_STOCK ? `Apenas ${available} em estoque` : 'Em estoque'}
        </p>
      )}

      {available > 0 && remaining <= 0 && (
        <p className="text-sm text-muted">
          Você já colocou todas as unidades disponíveis no <Link to="/carrinho" className="link">carrinho</Link>.
        </p>
      )}

      {remaining > 0 && (
        <>
          <div>
            <label className="label" htmlFor="quantidade">Quantidade</label>
            <select
              id="quantidade"
              className="field w-24"
              value={chosen}
              onChange={(event) => setQty(Number(event.target.value))}
            >
              {Array.from({ length: options }, (_, index) => (
                <option key={index + 1} value={index + 1}>{index + 1}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-primary min-h-12 text-base"
            onClick={() => {
              cart.add(product.id, chosen)
              navigate('/checkout')
            }}
          >
            Comprar agora
          </button>
          <button
            type="button"
            className="btn btn-brand min-h-12 text-base"
            onClick={() => {
              cart.add(product.id, chosen)
              setQty(1)
              notify('Produto adicionado ao carrinho.')
            }}
          >
            Adicionar ao carrinho
          </button>
        </>
      )}

      <ul className="flex flex-col gap-2 border-t border-line pt-3 text-sm text-muted">
        <li className="flex gap-2"><ShieldCheck className="size-4 flex-none" aria-hidden="true" />Vendido e entregue por SmartStock</li>
        <li className="flex gap-2"><RotateCcw className="size-4 flex-none" aria-hidden="true" />Devolução grátis em até 30 dias</li>
      </ul>
    </aside>
  )
}

function Reviews({ product }: { product: Product }) {
  const reviews = useMemo(() => reviewsFor(product), [product])

  if (product.reviewCount === 0) {
    return (
      <section className="card mt-4 p-5" aria-labelledby="avaliacoes">
        <h2 id="avaliacoes" className="text-xl font-semibold">Avaliações</h2>
        <p className="mt-1 text-muted">Este produto ainda não tem avaliações.</p>
      </section>
    )
  }

  return (
    <section className="card mt-4 grid gap-6 p-5 md:grid-cols-[17rem_minmax(0,1fr)]" aria-labelledby="avaliacoes">
      <div>
        <h2 id="avaliacoes" className="text-xl font-semibold">Avaliações</h2>
        <p className="mt-2 flex items-center gap-2">
          <span className="text-4xl font-semibold tabular-nums">{formatRating(product.rating)}</span>
          <Stars rating={product.rating} className="text-lg" />
        </p>
        <p className="text-sm text-muted">{formatCount(product.reviewCount)} avaliações</p>
        <ul className="mt-3 flex flex-col gap-1">
          {ratingBreakdown(product.rating).map(({ stars, percent }) => (
            <li key={stars} className="grid grid-cols-[1rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm">
              <span className="tabular-nums">{stars}</span>
              <span className="h-2 overflow-hidden rounded-full bg-raised">
                <span className="block h-full rounded-full bg-[var(--star)]" style={{ width: `${percent}%` }} />
              </span>
              <span className="text-right tabular-nums text-muted">{percent}%</span>
            </li>
          ))}
        </ul>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {reviews.map((review) => (
          <li key={review.author} className="py-3 first:pt-0 last:pb-0">
            <p className="flex items-center gap-2 text-sm">
              <Stars rating={review.stars} className="text-sm" />
              <span className="font-medium">{review.author}</span>
              <span className="text-muted">· Compra verificada</span>
            </p>
            <p className="mt-1 text-[0.9375rem]">{review.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ProductPage() {
  const { id } = useParams()
  const { state } = useShop()
  const product = state.products.find((candidate) => candidate.id === id)

  useEffect(() => {
    if (product) document.title = `${product.title} | SmartStock`
  }, [product])

  if (!product) {
    return (
      <div className="card p-8 text-center">
        <h1 className="text-xl font-semibold">Este produto não está mais disponível.</h1>
        <Link to="/busca" className="btn btn-primary mt-4">Ver outros produtos</Link>
      </div>
    )
  }

  const discount = discountPercent(product)
  const related = state.products
    .filter((candidate) => candidate.category === product.category && candidate.id !== product.id)
    .sort((a, b) => b.soldCount - a.soldCount)
    .slice(0, 6)

  return (
    <>
      <nav aria-label="Caminho" className="mb-3 text-sm text-muted">
        <Link to="/" className="link">Início</Link>
        <span aria-hidden="true"> › </span>
        <Link to={`/busca?categoria=${encodeURIComponent(product.category)}`} className="link">{product.category}</Link>
      </nav>

      <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_20rem]">
        <div className="card p-4">
          <ProductImage src={product.image} alt={product.title} className="mx-auto aspect-square w-full max-w-[32rem]" />
        </div>

        <div className="flex flex-col gap-3 p-1">
          <h1 className="text-2xl font-semibold leading-tight">{product.title}</h1>
          {product.reviewCount > 0 ? (
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <span className="font-semibold tabular-nums">{formatRating(product.rating)}</span>
              <Stars rating={product.rating} className="text-base" />
              <a href="#avaliacoes" className="link tabular-nums">{formatCount(product.reviewCount)} avaliações</a>
              <span className="text-muted">· {formatCount(product.soldCount)} vendidos</span>
            </p>
          ) : (
            <p className="text-sm font-semibold text-link">Novidade</p>
          )}
          {discount > 0 && product.listPriceCents && (
            <p className="flex items-center gap-2">
              <span className="rounded-[3px] bg-deal px-1.5 py-0.5 text-sm font-semibold text-white">{discount}% OFF</span>
              <span className="text-muted">De <span className="line-through">{formatBRL(product.listPriceCents)}</span> por {formatBRL(product.priceCents)}</span>
            </p>
          )}
          {product.highlights.length > 0 && (
            <section aria-labelledby="destaques">
              <h2 id="destaques" className="mb-1.5 font-semibold">Sobre este item</h2>
              <ul className="flex flex-col gap-1.5 text-[0.9375rem]">
                {product.highlights.map((highlight) => (
                  <li key={highlight} className="flex gap-2">
                    <Check className="mt-0.5 size-4 flex-none text-deal" aria-hidden="true" />
                    {highlight}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {product.description && (
            <section aria-labelledby="descricao">
              <h2 id="descricao" className="mb-1.5 font-semibold">Descrição</h2>
              <p className="max-w-[65ch] text-[0.9375rem] leading-relaxed">{product.description}</p>
            </section>
          )}
          <p className="text-sm text-muted">Código do produto: {product.sku}</p>
        </div>

        <div className="md:col-span-2 lg:sticky lg:top-32 lg:col-span-1">
          <BuyBox key={product.id} product={product} />
        </div>
      </div>

      <Reviews product={product} />

      {related.length > 0 && (
        <section className="mt-7" aria-labelledby="relacionados">
          <h2 id="relacionados" className="mb-3 text-xl font-semibold">Quem viu este produto também viu</h2>
          <ProductRow products={related} />
        </section>
      )}
    </>
  )
}

import { SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { formatCount, parsePriceToCents } from '../domain/format'
import { discountPercent, hasFreeShipping } from '../domain/pricing'
import { availableQty, CATEGORIES } from '../domain/types'
import type { Product } from '../domain/types'
import { byRelevance, ProductCard, Stars } from './ProductCard'
import { useShop } from './ShopContext'

type SortKey = 'relevancia' | 'menor-preco' | 'maior-preco' | 'vendidos' | 'avaliacao'

const SORTERS: Record<SortKey, (a: Product, b: Product) => number> = {
  relevancia: byRelevance,
  'menor-preco': (a, b) => a.priceCents - b.priceCents,
  'maior-preco': (a, b) => b.priceCents - a.priceCents,
  vendidos: (a, b) => b.soldCount - a.soldCount,
  avaliacao: (a, b) => b.rating - a.rating,
}

const PRICE_RANGES = [
  { label: 'Até R$ 50', max: '50' },
  { label: 'De R$ 50 a R$ 200', min: '50', max: '200' },
  { label: 'De R$ 200 a R$ 1.000', min: '200', max: '1000' },
  { label: 'Acima de R$ 1.000', min: '1000' },
]

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function Filters({ products }: { products: Product[] }) {
  const [params, setParams] = useSearchParams()

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const category = params.get('categoria')
  const min = params.get('min') ?? ''
  const max = params.get('max') ?? ''
  const hasFilters = ['categoria', 'min', 'max', 'frete', 'oferta', 'nota', 'estoque'].some((key) => params.has(key))

  return (
    <div className="flex flex-col gap-5">
      {hasFilters && (
        <button
          type="button"
          className="link w-fit cursor-pointer text-left text-sm font-medium"
          onClick={() => update({ categoria: null, min: null, max: null, frete: null, oferta: null, nota: null, estoque: null })}
        >
          Limpar filtros
        </button>
      )}

      <section aria-labelledby="f-categoria">
        <h2 id="f-categoria" className="mb-1.5 font-semibold">Categoria</h2>
        <ul className="flex flex-col">
          {CATEGORIES.map((item) => (
            <li key={item}>
              <button
                type="button"
                aria-pressed={category === item}
                className={`flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 text-left text-[0.9375rem] hover:text-link ${
                  category === item ? 'font-semibold text-link' : ''
                }`}
                onClick={() => update({ categoria: category === item ? null : item })}
              >
                {item}
                <span className="text-sm font-normal tabular-nums text-muted">
                  {products.filter((product) => product.category === item).length}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="f-preco">
        <h2 id="f-preco" className="mb-1.5 font-semibold">Preço</h2>
        <ul className="flex flex-col">
          {PRICE_RANGES.map((range) => {
            const active = min === (range.min ?? '') && max === (range.max ?? '')
            return (
              <li key={range.label}>
                <button
                  type="button"
                  aria-pressed={active}
                  className={`flex min-h-8 cursor-pointer items-center text-left text-[0.9375rem] hover:text-link ${active ? 'font-semibold text-link' : ''}`}
                  onClick={() => update(active ? { min: null, max: null } : { min: range.min ?? null, max: range.max ?? null })}
                >
                  {range.label}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input
            className="field"
            name="preco-minimo"
            inputMode="decimal"
            placeholder="Mínimo"
            aria-label="Preço mínimo em reais"
            value={min}
            onChange={(event) => update({ min: event.target.value || null })}
          />
          <input
            className="field"
            name="preco-maximo"
            inputMode="decimal"
            placeholder="Máximo"
            aria-label="Preço máximo em reais"
            value={max}
            onChange={(event) => update({ max: event.target.value || null })}
          />
        </div>
      </section>

      <section aria-labelledby="f-nota">
        <h2 id="f-nota" className="mb-1.5 font-semibold">Avaliação</h2>
        <button
          type="button"
          aria-pressed={params.get('nota') === '4'}
          className={`flex min-h-8 cursor-pointer items-center gap-2 text-[0.9375rem] hover:text-link ${params.get('nota') === '4' ? 'font-semibold text-link' : ''}`}
          onClick={() => update({ nota: params.get('nota') === '4' ? null : '4' })}
        >
          <Stars rating={4} className="text-sm" /> ou mais
        </button>
      </section>

      <section aria-labelledby="f-outros" className="flex flex-col">
        <h2 id="f-outros" className="mb-1.5 font-semibold">Outros filtros</h2>
        {[
          { key: 'frete', label: 'Frete grátis' },
          { key: 'oferta', label: 'Em oferta' },
          { key: 'estoque', label: 'Disponível para compra' },
        ].map(({ key, label }) => (
          <label key={key} className="flex min-h-8 cursor-pointer items-center gap-2.5 text-[0.9375rem]">
            <input
              type="checkbox"
              name={key}
              className="size-4 accent-[var(--brand)]"
              checked={params.has(key)}
              onChange={(event) => update({ [key]: event.target.checked ? '1' : null })}
            />
            {label}
          </label>
        ))}
      </section>
    </div>
  )
}

export function SearchPage() {
  const { state } = useShop()
  const [params, setParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (filtersOpen && !element?.open) element?.showModal()
    if (!filtersOpen && element?.open) element.close()
  }, [filtersOpen])

  const query = params.get('q')?.trim() ?? ''
  const category = params.get('categoria')
  const sort = (params.get('ordem') ?? 'relevancia') as SortKey

  const results = useMemo(() => {
    const terms = normalize(query)
    const min = parsePriceToCents(params.get('min') ?? '')
    const max = parsePriceToCents(params.get('max') ?? '')
    return state.products
      .filter((product) => {
        if (terms && !normalize(`${product.title} ${product.description} ${product.category}`).includes(terms)) return false
        if (category && product.category !== category) return false
        if (min !== null && product.priceCents < min) return false
        if (max !== null && product.priceCents > max) return false
        if (params.has('frete') && !hasFreeShipping(product.priceCents)) return false
        if (params.has('oferta') && discountPercent(product) === 0) return false
        if (params.has('nota') && product.rating < 4) return false
        if (params.has('estoque') && availableQty(product, state.orders) === 0) return false
        return true
      })
      .sort(SORTERS[sort] ?? byRelevance)
  }, [state.products, state.orders, params, query, category, sort])

  const heading = query ? `Resultados para "${query}"` : category ?? (params.has('oferta') ? 'Ofertas do dia' : 'Todos os produtos')

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="card sticky top-32 hidden max-h-[calc(100dvh-9rem)] overflow-y-auto p-4 lg:block" aria-label="Filtros">
        <Filters products={state.products} />
      </aside>

      <section aria-labelledby="resultado">
        <nav aria-label="Caminho" className="mb-2 text-sm text-muted">
          <Link to="/" className="link">Início</Link>
          <span aria-hidden="true"> › </span>
          <span>{heading}</span>
        </nav>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 id="resultado" className="text-2xl font-semibold">{heading}</h1>
            <p className="text-sm text-muted" aria-live="polite">
              {results.length === 1 ? '1 resultado' : `${formatCount(results.length)} resultados`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn lg:hidden" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filtrar
            </button>
            <label className="text-sm font-medium" htmlFor="ordem">Ordenar por</label>
            <select
              id="ordem"
              className="field w-auto"
              value={sort}
              onChange={(event) => {
                const next = new URLSearchParams(params)
                next.set('ordem', event.target.value)
                setParams(next, { replace: true })
              }}
            >
              <option value="relevancia">Mais relevantes</option>
              <option value="vendidos">Mais vendidos</option>
              <option value="menor-preco">Menor preço</option>
              <option value="maior-preco">Maior preço</option>
              <option value="avaliacao">Melhor avaliados</option>
            </select>
          </div>
        </div>

        {results.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {results.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="card p-8 text-center">
            <p className="text-lg font-semibold">Não encontramos produtos com esses critérios.</p>
            <p className="mt-1 text-muted">Confira a ortografia, use termos mais gerais ou limpe os filtros.</p>
            <Link to="/busca" className="btn btn-primary mt-4">Ver todos os produtos</Link>
          </div>
        )}
      </section>

      <dialog
        ref={dialog}
        className="sheet"
        aria-label="Filtros"
        onClose={() => setFiltersOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setFiltersOpen(false)
        }}
      >
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Filtros</h2>
            <button type="button" className="btn size-10 p-0" aria-label="Fechar filtros" onClick={() => setFiltersOpen(false)}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <Filters products={state.products} />
          <button type="button" className="btn btn-primary mt-auto min-h-11" onClick={() => setFiltersOpen(false)}>
            Ver {results.length === 1 ? '1 resultado' : `${results.length} resultados`}
          </button>
        </div>
      </dialog>
    </div>
  )
}

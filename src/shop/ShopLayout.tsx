import { Package, Search, ShoppingCart, Store } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useWarehouse } from '../client/warehouseClient'
import { CATEGORIES } from '../domain/types'
import { Logo, useSurface } from '../ui/common'
import { ShopContext } from './ShopContext'
import { useCart } from './useCart'

function SearchBar() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [category, setCategory] = useState(params.get('categoria') ?? '')

  useEffect(() => {
    setQuery(params.get('q') ?? '')
    setCategory(params.get('categoria') ?? '')
  }, [params])

  function submit(event: FormEvent) {
    event.preventDefault()
    const next = new URLSearchParams()
    if (query.trim()) next.set('q', query.trim())
    if (category) next.set('categoria', category)
    navigate(`/busca?${next}`)
  }

  return (
    <form onSubmit={submit} role="search" className="flex min-w-0 flex-1 overflow-hidden rounded-[var(--radius-control)] bg-white text-ink">
      <select
        name="categoria-busca"
        aria-label="Buscar em"
        className="hidden max-w-40 cursor-pointer border-r border-line bg-raised px-2 text-sm md:block"
        value={category}
        onChange={(event) => setCategory(event.target.value)}
      >
        <option value="">Todas</option>
        {CATEGORIES.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
      <input
        type="search"
        name="busca"
        className="min-h-11 min-w-0 flex-1 px-3 text-base outline-offset-[-2px] placeholder:text-muted"
        placeholder="Buscar produtos, marcas e muito mais"
        aria-label="Buscar produtos"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <button
        type="submit"
        aria-label="Buscar"
        className="flex w-12 flex-none cursor-pointer items-center justify-center bg-accent text-on-accent transition-colors duration-150 hover:bg-[var(--accent-hover)]"
      >
        <Search className="size-5" aria-hidden="true" />
      </button>
    </form>
  )
}

export function ShopLayout() {
  useSurface('shop', 'SmartStock | Compre online com entrega em todo o Brasil')
  const state = useWarehouse()
  const cart = useCart(state)
  const { pathname } = useLocation()
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const notify = useCallback((message: string) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  const value = useMemo(() => ({ state, cart, notify }), [state, cart, notify])

  return (
    <ShopContext.Provider value={value}>
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-20 bg-brand text-white">
          <div className="mx-auto flex max-w-[92rem] flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5 lg:px-6">
            <Link to="/" aria-label="SmartStock, página inicial" className="flex-none">
              <Logo />
            </Link>
            <div className="order-last flex basis-full lg:order-none lg:flex-1 lg:basis-auto">
              <SearchBar />
            </div>
            <nav aria-label="Sua conta" className="ml-auto flex flex-none items-center gap-1 lg:ml-0">
              <Link
                to="/pedidos"
                className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-sm font-medium hover:bg-brand-soft"
              >
                <Package className="size-5" aria-hidden="true" />
                Meus pedidos
              </Link>
              <Link
                to="/carrinho"
                className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-sm font-medium hover:bg-brand-soft"
                aria-label={`Carrinho com ${cart.count} ${cart.count === 1 ? 'item' : 'itens'}`}
              >
                <span className="relative">
                  <ShoppingCart className="size-6" aria-hidden="true" />
                  {cart.count > 0 && (
                    <span className="absolute -right-2 -top-2 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-accent px-1 text-xs font-semibold tabular-nums text-on-accent">
                      {cart.count}
                    </span>
                  )}
                </span>
                <span className="hidden sm:inline">Carrinho</span>
              </Link>
            </nav>
          </div>
          <div className="bg-brand-soft">
            <nav
              aria-label="Categorias"
              className="mx-auto flex max-w-[92rem] items-center gap-1 overflow-x-auto px-3 text-sm whitespace-nowrap lg:px-6"
            >
              <Link to="/busca?oferta=1" className="flex min-h-9 items-center rounded-[3px] px-2 font-semibold text-accent hover:bg-brand">
                Ofertas do dia
              </Link>
              <Link to="/busca?ordem=vendidos" className="flex min-h-9 items-center rounded-[3px] px-2 hover:bg-brand">
                Mais vendidos
              </Link>
              {CATEGORIES.map((category) => (
                <Link
                  key={category}
                  to={`/busca?categoria=${encodeURIComponent(category)}`}
                  className="flex min-h-9 items-center rounded-[3px] px-2 hover:bg-brand"
                >
                  {category}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[92rem] flex-1 px-3 py-4 lg:px-6">
          <Outlet />
        </main>

        <footer className="mt-6 bg-brand text-sm text-white">
          <div className="mx-auto grid max-w-[92rem] gap-6 px-3 py-8 sm:grid-cols-3 lg:px-6">
            <div>
              <h2 className="mb-2 font-semibold">Compre</h2>
              <ul className="flex flex-col gap-1.5">
                <li><Link to="/busca?oferta=1" className="hover:underline">Ofertas do dia</Link></li>
                <li><Link to="/busca?ordem=vendidos" className="hover:underline">Mais vendidos</Link></li>
                <li><Link to="/busca" className="hover:underline">Todos os produtos</Link></li>
              </ul>
            </div>
            <div>
              <h2 className="mb-2 font-semibold">Sua conta</h2>
              <ul className="flex flex-col gap-1.5">
                <li><Link to="/pedidos" className="hover:underline">Meus pedidos</Link></li>
                <li><Link to="/carrinho" className="hover:underline">Carrinho</Link></li>
              </ul>
            </div>
            <div>
              <h2 className="mb-2 font-semibold">Venda no SmartStock</h2>
              <Link to="/admin" target="_blank" className="inline-flex items-center gap-2 hover:underline">
                <Store className="size-4" aria-hidden="true" />
                Área do vendedor
              </Link>
            </div>
          </div>
          <p className="border-t border-brand-soft px-3 py-3 text-center">
            Projeto acadêmico. Produtos, preços, avaliações e pedidos são fictícios, e nenhum pagamento é processado.
          </p>
        </footer>

        {toast && (
          <div
            role="status"
            className="toast fixed bottom-4 left-1/2 z-30 flex w-[min(26rem,calc(100vw-1.5rem))] -translate-x-1/2 items-center justify-between gap-3 rounded-[var(--radius)] bg-brand px-4 py-3 text-sm text-white shadow-lg"
          >
            <span>{toast}</span>
            <Link to="/carrinho" className="flex-none font-semibold text-accent hover:underline">
              Ver carrinho
            </Link>
          </div>
        )}
      </div>
    </ShopContext.Provider>
  )
}

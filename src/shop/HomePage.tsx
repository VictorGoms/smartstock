import { ChevronLeft, ChevronRight, CreditCard, RotateCcw, ShieldCheck, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatBRL } from '../domain/format'
import { FREE_SHIPPING_CENTS } from '../domain/pricing'
import { CATEGORIES } from '../domain/types'
import type { Category, Product } from '../domain/types'
import { byRelevance, ProductRow } from './ProductCard'
import { useShop } from './ShopContext'

const SLIDES = [
  {
    title: 'Semana da tecnologia',
    text: 'Notebooks, celulares e tablets com desconto e parcelamento em até 12x sem juros.',
    cta: 'Ver eletrônicos',
    to: `/busca?categoria=${encodeURIComponent('Eletrônicos')}&oferta=1`,
    tone: 'bg-[oklch(0.36_0.12_262)] text-white',
    images: ['/products/82.webp', '/products/129.webp', '/products/107.webp'],
  },
  {
    title: 'Sua casa do seu jeito',
    text: 'Cozinha, decoração e móveis com frete grátis em compras acima de R$ 99.',
    cta: 'Ver casa e móveis',
    to: `/busca?categoria=${encodeURIComponent('Casa e Móveis')}`,
    tone: 'bg-accent text-on-accent',
    images: ['/products/66.webp', '/products/51.webp', '/products/46.webp'],
  },
  {
    title: 'Moda que combina com você',
    text: 'Óculos, relógios, bolsas e tênis para renovar o visual.',
    cta: 'Ver moda e acessórios',
    to: `/busca?categoria=${encodeURIComponent('Moda e Acessórios')}`,
    tone: 'bg-[oklch(0.4_0.13_25)] text-white',
    images: ['/products/91.webp', '/products/154.webp', '/products/176.webp'],
  },
]

const SLIDE_MS = 6000

function Hero() {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setIndex((current) => (current + 1) % SLIDES.length), SLIDE_MS)
    return () => clearInterval(timer)
  }, [paused])

  const slide = SLIDES[index]
  const go = (step: number) => setIndex((index + step + SLIDES.length) % SLIDES.length)

  return (
    <section
      aria-roledescription="carrossel"
      aria-label="Destaques"
      className={`relative overflow-hidden rounded-[var(--radius)] transition-colors duration-300 ${slide.tone}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="grid min-h-72 items-center gap-4 px-14 py-7 md:grid-cols-2 lg:px-20">
        <div>
          <h1 className="text-3xl font-semibold leading-tight md:text-5xl">{slide.title}</h1>
          <p className="mt-3 max-w-[32rem] text-base md:text-lg">{slide.text}</p>
          <Link
            to={slide.to}
            className="mt-5 inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-white px-5 font-semibold text-ink transition-opacity duration-150 hover:opacity-90"
          >
            {slide.cta}
          </Link>
        </div>
        <div className="hidden grid-cols-3 items-center md:grid" aria-hidden="true">
          {slide.images.map((src) => (
            <img key={src} src={src} alt="" className="aspect-square w-full object-contain drop-shadow-lg" />
          ))}
        </div>
      </div>
      <button
        type="button"
        aria-label="Destaque anterior"
        className="absolute left-2 top-1/2 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-ink shadow"
        onClick={() => go(-1)}
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Próximo destaque"
        className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-ink shadow"
        onClick={() => go(1)}
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </section>
  )
}

function Section({ title, to, children }: { title: string; to: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold md:text-2xl">{title}</h2>
        <Link to={to} className="link flex-none text-sm font-medium">
          Ver todos
        </Link>
      </div>
      {children}
    </section>
  )
}

const BENEFITS = [
  { icon: Truck, title: 'Frete grátis', text: `Em compras acima de ${formatBRL(FREE_SHIPPING_CENTS)}` },
  { icon: CreditCard, title: 'Até 12x sem juros', text: 'No cartão de crédito' },
  { icon: RotateCcw, title: 'Devolução grátis', text: 'Em até 30 dias' },
  { icon: ShieldCheck, title: 'Compra garantida', text: 'Do pedido à entrega' },
]

export function HomePage() {
  const { state } = useShop()

  const { offers, bestSellers, categories } = useMemo(() => {
    const ranked = [...state.products].sort(byRelevance)
    const offers = ranked.filter((product) => product.listPriceCents).slice(0, 6)
    const shown = new Set(offers.map((product) => product.id))
    const bestSellers = ranked.filter((product) => !shown.has(product.id)).slice(0, 6)
    const categories = CATEGORIES.map((category): [Category, Product | undefined] => [
      category,
      ranked.find((product) => product.category === category && product.image),
    ])
    return { offers, bestSellers, categories }
  }, [state.products])

  const byCategory = (category: Category) =>
    [...state.products]
      .filter((product) => product.category === category)
      .sort((a, b) => b.soldCount - a.soldCount)
      .slice(0, 6)

  return (
    <>
      <Hero />

      <ul className="card mt-4 grid grid-cols-2 gap-y-3 p-4 lg:grid-cols-4">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3">
            <Icon className="size-6 flex-none text-link" aria-hidden="true" />
            <span className="leading-tight">
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-sm text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      <Section title="Ofertas do dia" to="/busca?oferta=1">
        <ProductRow products={offers} />
      </Section>

      <section className="mt-7" aria-labelledby="categorias">
        <h2 id="categorias" className="mb-3 text-xl font-semibold md:text-2xl">
          Compre por categoria
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map(([category, product]) => (
            <li key={category}>
              <Link
                to={`/busca?categoria=${encodeURIComponent(category)}`}
                className="card flex items-center gap-3 p-3 font-medium transition-shadow duration-200 hover:shadow-md"
              >
                {product && <img src={product.image} alt="" loading="lazy" className="size-14 flex-none object-contain" />}
                <span className="leading-tight">{category}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Section title="Mais vendidos" to="/busca?ordem=vendidos">
        <ProductRow products={bestSellers} />
      </Section>

      <Section title="Eletrônicos" to={`/busca?categoria=${encodeURIComponent('Eletrônicos')}`}>
        <ProductRow products={byCategory('Eletrônicos')} />
      </Section>

      <Section title="Moda e acessórios" to={`/busca?categoria=${encodeURIComponent('Moda e Acessórios')}`}>
        <ProductRow products={byCategory('Moda e Acessórios')} />
      </Section>
    </>
  )
}

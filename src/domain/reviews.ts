import type { Product } from './types'

const POOL = [
  { author: 'Mariana S.', stars: 5, text: 'Chegou antes do prazo e é exatamente como nas fotos. Recomendo.' },
  { author: 'Rafael T.', stars: 5, text: 'Ótima qualidade pelo preço. Comprarei de novo.' },
  { author: 'Camila R.', stars: 4, text: 'Gostei bastante. A embalagem veio bem protegida e a entrega foi rápida.' },
  { author: 'Eduardo P.', stars: 5, text: 'Superou o que eu esperava. O acabamento é muito bom.' },
  { author: 'Juliana M.', stars: 4, text: 'Bom produto, cumpre o que promete. Só achei que poderia vir com manual em português.' },
  { author: 'Thiago L.', stars: 5, text: 'Comprei para presente e a pessoa adorou.' },
  { author: 'Patrícia N.', stars: 3, text: 'É bom, mas esperava um pouco mais. Para o dia a dia atende bem.' },
  { author: 'Bruno A.', stars: 5, text: 'Compra tranquila do começo ao fim. Tudo certo.' },
]

function hash(text: string) {
  let value = 0
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0
  return value
}

export function reviewsFor(product: Product) {
  if (product.reviewCount === 0) return []
  const start = hash(product.id) % POOL.length
  return [0, 1, 2].map((offset) => POOL[(start + offset * 3) % POOL.length])
}

export function ratingBreakdown(rating: number) {
  const five = Math.min(92, Math.max(35, Math.round((rating - 3.2) * 50)))
  const four = Math.round((100 - five) * 0.65)
  const three = Math.round((100 - five - four) * 0.6)
  const two = Math.round((100 - five - four - three) * 0.6)
  return [
    { stars: 5, percent: five },
    { stars: 4, percent: four },
    { stars: 3, percent: three },
    { stars: 2, percent: two },
    { stars: 1, percent: 100 - five - four - three - two },
  ]
}

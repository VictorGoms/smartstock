import { useState } from 'react'
import { dispatch, useWarehouse } from '../client/warehouseClient'
import { SHELF_COLS } from '../domain/seed'
import { nicheLabel } from '../domain/types'
import { ProductImage } from '../ui/common'

export function NichesPage() {
  const state = useWarehouse()
  const [error, setError] = useState<string | null>(null)
  const outside = state.products.filter((product) => !product.binId).length

  async function assign(binId: string, productId: string) {
    const result = await dispatch({ type: 'niche/assign', binId, productId: productId || null })
    setError(result.ok ? null : result.error)
  }

  return (
    <div className="mx-auto flex max-w-[72rem] flex-col gap-4">
      <div>
        <h1 className="font-label text-3xl font-semibold tracking-tight">Nichos</h1>
        <p className="mt-0.5 max-w-[70ch] text-[0.9375rem] text-muted">
          Defina qual produto está guardado em cada nicho da estante. Os {outside} produtos fora da estante continuam à
          venda, mas não acendem LED e são separados manualmente no Monitor IoT.
        </p>
      </div>

      {error && <p className="border border-danger p-3 text-sm" role="alert">{error}</p>}

      <ul className="grid gap-3 sm:grid-cols-3">
        {state.bins.map((bin) => {
          const product = state.products.find((candidate) => candidate.binId === bin.id)
          const selectId = `nicho-${bin.id}`
          return (
            <li key={bin.id} className="flex flex-col gap-2 border border-line bg-surface p-3">
              <div className="flex items-baseline justify-between">
                <span className="code text-xl">{nicheLabel(bin)}</span>
                <span className="text-sm tabular-nums text-muted">LED {bin.ledIndex} da fita</span>
              </div>
              <div className="flex min-h-20 items-center gap-3">
                {product ? (
                  <>
                    <ProductImage src={product.image} alt="" className="size-20 flex-none" />
                    <span className="text-sm leading-tight">
                      {product.title}
                      <span className="block tabular-nums text-muted">{product.stock} em estoque</span>
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-muted">Nicho livre</span>
                )}
              </div>
              <div>
                <label className="label" htmlFor={selectId}>Produto guardado</label>
                <select
                  id={selectId}
                  className="field"
                  value={product?.id ?? ''}
                  onChange={(event) => void assign(bin.id, event.target.value)}
                >
                  <option value="">Nenhum (nicho livre)</option>
                  {state.products.map((candidate) => {
                    const current = state.bins.find((item) => item.id === candidate.binId)
                    return (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.title}
                        {current && current.id !== bin.id ? ` (hoje no ${nicheLabel(current)})` : ''}
                      </option>
                    )
                  })}
                </select>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-sm text-muted">
        A grade segue a estante vista de frente, com {SHELF_COLS} nichos por linha, da esquerda para a direita e de cima
        para baixo.
      </p>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { availableQty } from '../domain/types'
import type { Product, WarehouseState } from '../domain/types'

const STORAGE_KEY = 'smartstock:carrinho:v2'

function load(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    return {}
  }
}

export interface CartLine {
  product: Product
  qty: number
  available: number
}

export function useCart(state: WarehouseState) {
  const [quantities, setQuantities] = useState<Record<string, number>>(load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(quantities))
    } catch {
      // O carrinho continua valendo enquanto a página estiver aberta.
    }
  }, [quantities])

  const lines = useMemo<CartLine[]>(
    () =>
      Object.entries(quantities).flatMap(([id, qty]) => {
        const product = state.products.find((candidate) => candidate.id === id)
        if (!product) return []
        const available = availableQty(product, state.orders)
        return [{ product, available, qty: Math.min(qty, available) }]
      }),
    [quantities, state.products, state.orders],
  )

  return {
    lines,
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    subtotalCents: lines.reduce((sum, line) => sum + line.qty * line.product.priceCents, 0),
    quantityOf: (id: string) => lines.find((line) => line.product.id === id)?.qty ?? 0,
    add(id: string, qty = 1) {
      setQuantities((previous) => ({ ...previous, [id]: (previous[id] ?? 0) + qty }))
    },
    setQuantity(id: string, qty: number) {
      setQuantities(({ [id]: _removed, ...rest }) => (qty > 0 ? { ...rest, [id]: qty } : rest))
    },
    clear: () => setQuantities({}),
  }
}

export type Cart = ReturnType<typeof useCart>

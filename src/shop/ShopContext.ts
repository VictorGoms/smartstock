import { createContext, useContext } from 'react'
import type { WarehouseState } from '../domain/types'
import type { Cart } from './useCart'

export interface ShopValue {
  state: WarehouseState
  cart: Cart
  notify: (message: string) => void
}

export const ShopContext = createContext<ShopValue | null>(null)

export function useShop() {
  const value = useContext(ShopContext)
  if (!value) throw new Error('useShop precisa estar dentro de ShopLayout')
  return value
}

const ORDERS_KEY = 'smartstock:meus-pedidos:v2'

export function myOrderIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(ORDERS_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function rememberOrder(id: string) {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify([id, ...myOrderIds()]))
  } catch {
    // Sem armazenamento, o pedido só não aparece em "Meus pedidos".
  }
}

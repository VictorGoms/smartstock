import { seedState } from '../domain/seed'
import type { WarehouseState } from '../domain/types'

const STORAGE_KEY = 'smartstock:estado:v2'

export function loadState(): WarehouseState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return JSON.parse(stored) as WarehouseState
  } catch {
    // Sem acesso ao armazenamento: segue com os dados de demonstração.
  }
  return seedState()
}

export function saveState(state: WarehouseState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // A demonstração continua funcionando, só não sobrevive a um recarregamento.
  }
}

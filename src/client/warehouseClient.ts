import { useSyncExternalStore } from 'react'
import type { Action, ActionResult, WarehouseState } from '../domain/types'
import { loadState } from '../server/persistence'
import { BUS_NAME } from '../server/tabHost'
import type { BusMessage } from '../server/tabHost'

const REQUEST_TIMEOUT_MS = 4000

let current = loadState()
const listeners = new Set<() => void>()
const waiting = new Map<string, (result: ActionResult) => void>()
const channel = new BroadcastChannel(BUS_NAME)

channel.onmessage = ({ data }: MessageEvent<BusMessage>) => {
  if (data.kind === 'snapshot') {
    current = data.state
    listeners.forEach((listener) => listener())
  }
  if (data.kind === 'response') {
    waiting.get(data.id)?.(data.result)
    waiting.delete(data.id)
  }
}

channel.postMessage({ kind: 'hello' } satisfies BusMessage)

window.addEventListener('pageshow', (event) => {
  if (event.persisted) channel.postMessage({ kind: 'hello' } satisfies BusMessage)
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useWarehouse(): WarehouseState {
  return useSyncExternalStore(subscribe, () => current)
}

export function dispatch(action: Action): Promise<ActionResult> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      resolve({ ok: false, error: 'O servidor simulado não respondeu. Recarregue a página e tente de novo.' })
    }, REQUEST_TIMEOUT_MS)
    waiting.set(id, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
    channel.postMessage({ kind: 'request', id, action } satisfies BusMessage)
  })
}

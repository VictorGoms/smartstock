import type { Action, ActionResult, WarehouseState } from '../domain/types'
import { createSimulatedTransport } from '../iot/simulatedTransport'
import { loadState, saveState } from './persistence'
import { createWarehouse } from './warehouse'

export const BUS_NAME = 'smartstock-bus'
const LOCK_NAME = 'smartstock-server'

export type BusMessage =
  | { kind: 'hello' }
  | { kind: 'snapshot'; state: WarehouseState }
  | { kind: 'request'; id: string; action: Action }
  | { kind: 'response'; id: string; result: ActionResult }

function runServer() {
  const channel = new BroadcastChannel(BUS_NAME)

  const publish = (state: WarehouseState) => {
    saveState(state)
    channel.postMessage({ kind: 'snapshot', state } satisfies BusMessage)
  }

  const initial = loadState()
  const warehouse = createWarehouse({
    initial,
    // Uma queda simulada continua valendo quando outra aba assume o servidor.
    transport: createSimulatedTransport({ startPowered: initial.device.online }),
    onChange: publish,
  })

  channel.onmessage = ({ data }: MessageEvent<BusMessage>) => {
    if (data.kind === 'hello') publish(warehouse.state())
    if (data.kind === 'request') {
      const result = warehouse.handle(data.action)
      channel.postMessage({ kind: 'response', id: data.id, result } satisfies BusMessage)
    }
  }

  publish(warehouse.state())

  return () => {
    warehouse.close()
    channel.close()
  }
}

/**
 * Faz o papel do backend enquanto ele não existe: uma única aba por vez roda o
 * servidor simulado, e as outras assumem se ela sair. Isso permite abrir a loja
 * e o painel em janelas separadas durante a demonstração.
 */
export function startTabHost() {
  if (!('locks' in navigator)) {
    runServer()
    return
  }

  let stopServer: (() => void) | null = null
  let pendingRequest: AbortController | null = null

  function acquire() {
    pendingRequest = new AbortController()
    navigator.locks
      .request(LOCK_NAME, { signal: pendingRequest.signal }, () =>
        new Promise<void>((release) => {
          const close = runServer()
          stopServer = () => {
            close()
            release()
          }
        }),
      )
      .catch(() => {
        // Pedido cancelado porque a página saiu antes de virar servidor.
      })
  }

  // Sair de uma página sem liberar a trava deixou as outras abas sem servidor no
  // Chrome, então a liberação é explícita, inclusive ao ir para outro endereço.
  window.addEventListener('pagehide', () => {
    stopServer?.()
    stopServer = null
    pendingRequest?.abort()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) acquire()
  })

  acquire()
}

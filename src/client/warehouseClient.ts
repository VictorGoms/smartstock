import { useSyncExternalStore } from 'react'
import { seedState } from '../domain/seed'
import type { Action, ActionResult, WarehouseState } from '../domain/types'
import type { ClientMessage, ServerMessage } from '../server/protocol'

const REQUEST_TIMEOUT_MS = 6000
const PASSWORD_KEY = 'smartstock:senha-painel'

export type AdminAccess = 'checking' | 'open' | 'locked' | 'granted'

interface Connection {
  /** Já recebeu o estado do servidor nesta página. */
  ready: boolean
  connected: boolean
  admin: AdminAccess
}

// Até o servidor responder, as telas mostram os dados de demonstração.
let current: WarehouseState = seedState()
let connection: Connection = { ready: false, connected: false, admin: 'checking' }
const listeners = new Set<() => void>()
const waiting = new Map<string, (result: ActionResult) => void>()
let authWaiter: ((ok: boolean) => void) | null = null
let socket: WebSocket | null = null
let retryMs = 1000

const notify = () => listeners.forEach((listener) => listener())

function setConnection(next: Partial<Connection>) {
  connection = { ...connection, ...next }
  notify()
}

function storedPassword() {
  try {
    return sessionStorage.getItem(PASSWORD_KEY)
  } catch {
    return null
  }
}

function storePassword(password: string | null) {
  try {
    if (password) sessionStorage.setItem(PASSWORD_KEY, password)
    else sessionStorage.removeItem(PASSWORD_KEY)
  } catch {
    // Sem armazenamento: a senha vale só até recarregar a página.
  }
}

function send(message: ClientMessage) {
  if (socket?.readyState !== WebSocket.OPEN) return false
  socket.send(JSON.stringify(message))
  return true
}

function connect() {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
  socket = new WebSocket(url)

  socket.onopen = () => {
    retryMs = 1000
    setConnection({ connected: true })
  }

  socket.onmessage = ({ data }) => {
    let message: ServerMessage
    try {
      message = JSON.parse(String(data))
    } catch {
      return
    }
    switch (message.kind) {
      case 'hello': {
        const password = storedPassword()
        if (!message.adminRequired) setConnection({ admin: 'open' })
        else if (password) send({ kind: 'auth', password })
        else setConnection({ admin: 'locked' })
        break
      }
      case 'snapshot':
        current = message.state
        setConnection({ ready: true })
        break
      case 'auth':
        if (!message.ok) storePassword(null)
        setConnection({ admin: message.ok ? 'granted' : 'locked' })
        authWaiter?.(message.ok)
        authWaiter = null
        break
      case 'response':
        waiting.get(message.id)?.(message.result)
        waiting.delete(message.id)
        break
    }
  }

  socket.onclose = () => {
    setConnection({ connected: false })
    setTimeout(connect, retryMs)
    retryMs = Math.min(retryMs * 2, 8000)
  }
}

connect()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useWarehouse(): WarehouseState {
  return useSyncExternalStore(subscribe, () => current)
}

export function useConnection(): Connection {
  return useSyncExternalStore(subscribe, () => connection)
}

export function dispatch(action: Action): Promise<ActionResult> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      resolve({ ok: false, error: 'O servidor não respondeu. Confira a internet e tente de novo.' })
    }, REQUEST_TIMEOUT_MS)
    waiting.set(id, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
    if (!send({ kind: 'request', id, action })) {
      clearTimeout(timer)
      waiting.delete(id)
      resolve({ ok: false, error: 'Sem conexão com o servidor. Aguarde reconectar e tente de novo.' })
    }
  })
}

/** Confere a senha do painel com o servidor. */
export function login(password: string): Promise<boolean> {
  return new Promise((resolve) => {
    authWaiter = (ok) => {
      if (ok) storePassword(password)
      resolve(ok)
    }
    if (!send({ kind: 'auth', password })) {
      authWaiter = null
      resolve(false)
    }
  })
}

export function logout() {
  storePassword(null)
  setConnection({ admin: 'locked' })
  socket?.close()
}

import type { Action, ActionResult, WarehouseState } from '../domain/types'

/** Mensagens do navegador para o servidor, pelo WebSocket em /ws. */
export type ClientMessage = { kind: 'request'; id: string; action: Action } | { kind: 'auth'; password: string }

/** Mensagens do servidor para o navegador. */
export type ServerMessage =
  | { kind: 'hello'; adminRequired: boolean }
  | { kind: 'snapshot'; state: WarehouseState }
  | { kind: 'response'; id: string; result: ActionResult }
  | { kind: 'auth'; ok: boolean }

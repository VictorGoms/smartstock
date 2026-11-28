/**
 * Servidor do SmartStock: entrega o site, roda as regras do armazém e conversa com o ESP32 e a câmera.
 *
 * Variáveis de ambiente (no Railway, em Variables):
 *   PORT            porta HTTP (o Railway define sozinho)
 *   ADMIN_PASSWORD  senha do painel e da página da câmera (sem ela, o painel fica aberto)
 *   DEVICE_TOKEN    chave que o ESP32 manda em cada sincronização (a mesma do segredos.h)
 *   DATA_DIR        pasta onde o estado é salvo (no Railway, o volume montado em /data)
 *   SIMULAR_ESP32   "1" para ensaiar sem a maquete, com um ESP32 de mentira
 */
import { timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { WebSocket, WebSocketServer } from 'ws'
import { seedState } from '../src/domain/seed'
import { cameraOnline, PUBLIC_ACTIONS } from '../src/domain/types'
import type { ActionResult, WarehouseState } from '../src/domain/types'
import { decodeReport, encodeFlags } from '../src/iot/device'
import { createSimulatedDevice } from '../src/iot/simulatedDevice'
import type { ClientMessage, ServerMessage } from '../src/server/protocol'
import { createWarehouse } from '../src/server/warehouse'

const PORT = Number(process.env.PORT ?? 3000)
const ROOT = process.cwd()
const DIST = join(ROOT, 'dist')
const DATA_DIR = process.env.DATA_DIR ?? join(ROOT, 'data')
const STATE_FILE = join(DATA_DIR, 'estado.json')
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? ''
const DEVICE_TOKEN = process.env.DEVICE_TOKEN ?? ''
const SIMULATE = process.env.SIMULAR_ESP32 === '1'
/** Sem sincronizar por este tempo, o ESP32 passa a contar como offline. */
const DEVICE_TIMEOUT_MS = 5000
/** Muda quando o formato do estado muda: um arquivo antigo é trocado pelos dados de demonstração. */
const STATE_VERSION = 3

function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// ---------- Estado salvo em arquivo ----------

function loadState(): WarehouseState {
  try {
    const saved = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
    if (saved?.version === STATE_VERSION && saved.state) return saved.state as WarehouseState
  } catch {
    // Primeira execução ou arquivo ilegível: começa com os dados de demonstração.
  }
  return seedState()
}

function saveNow() {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    const temporary = `${STATE_FILE}.tmp`
    writeFileSync(temporary, JSON.stringify({ version: STATE_VERSION, state: warehouse.state() }))
    renameSync(temporary, STATE_FILE)
  } catch (error) {
    console.error('Não consegui salvar o estado:', error)
  }
}

let saveTimer: NodeJS.Timeout | null = null
function scheduleSave() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    saveNow()
  }, 1000)
}

// ---------- Navegadores conectados ----------

interface Client {
  socket: WebSocket
  admin: boolean
  alive: boolean
}
const clients = new Set<Client>()

function sendTo(client: Client, message: ServerMessage) {
  if (client.socket.readyState === WebSocket.OPEN) client.socket.send(JSON.stringify(message))
}

let broadcastTimer: NodeJS.Timeout | null = null
function scheduleBroadcast() {
  if (broadcastTimer) return
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null
    const message = JSON.stringify({ kind: 'snapshot', state: warehouse.state() } satisfies ServerMessage)
    for (const client of clients) {
      if (client.socket.readyState === WebSocket.OPEN) client.socket.send(message)
    }
  }, 100)
}

// ---------- Armazém ----------

let simulated: ReturnType<typeof createSimulatedDevice> | null = null
const warehouse = createWarehouse({
  initial: loadState(),
  onChange: () => {
    scheduleBroadcast()
    scheduleSave()
  },
  simulator: SIMULATE
    ? {
        toggleSensor: (index) => simulated?.toggleSensor(index),
        setPower: (on) => simulated?.setPower(on),
      }
    : undefined,
})

if (SIMULATE) {
  const bins = [...warehouse.state().bins].sort((a, b) => a.ledIndex - b.ledIndex)
  simulated = createSimulatedDevice({
    size: bins.length,
    sync: warehouse.deviceSync,
    goOffline: warehouse.deviceOffline,
    sensors: bins.map((bin) => warehouse.state().leds[bin.id].sensor !== false),
  })
}

setInterval(() => {
  const { device } = warehouse.state()
  if (device.online && device.lastSeenAt !== null && Date.now() - device.lastSeenAt > DEVICE_TIMEOUT_MS) {
    warehouse.deviceOffline()
  }
}, 1000)

// ---------- HTTP ----------

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Senha',
}

function send(res: ServerResponse, status: number, body: string, type: string, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': type, ...headers })
  res.end(body)
}

const sendJson = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
  send(res, status, JSON.stringify(body), 'application/json; charset=utf-8', headers)

function readBody(req: IncomingMessage, limit: number) {
  return new Promise<string>((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('corpo grande demais'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** O ESP32 sincroniza aqui a cada meio segundo. */
function handleDevice(url: URL, res: ServerResponse) {
  if (DEVICE_TOKEN && !sameSecret(url.searchParams.get('t') ?? '', DEVICE_TOKEN)) {
    return send(res, 401, 'token invalido', 'text/plain')
  }
  if (SIMULATE) return send(res, 409, 'servidor com o ESP32 simulado', 'text/plain')
  const flags = warehouse.deviceSync(decodeReport(url.searchParams, warehouse.state().bins.length))
  send(res, 200, encodeFlags(flags), 'text/plain', { 'Cache-Control': 'no-store' })
}

/** A ESP32-CAM avisa aqui, a cada 15 s, o IP dela na rede local. */
function handleCameraPing(url: URL, res: ServerResponse) {
  if (DEVICE_TOKEN && !sameSecret(url.searchParams.get('t') ?? '', DEVICE_TOKEN)) {
    return send(res, 401, 'token invalido', 'text/plain')
  }
  const ip = url.searchParams.get('ip') ?? ''
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return send(res, 400, 'ip invalido', 'text/plain')
  const rssi = Number(url.searchParams.get('rssi'))
  warehouse.cameraPing(ip, Number.isFinite(rssi) && rssi < 0 ? rssi : null)
  send(res, 200, 'ok', 'text/plain', { 'Cache-Control': 'no-store' })
}

/**
 * A página da câmera (aberta no notebook) usa este endereço:
 *   GET  pergunta o IP que a câmera avisou;
 *   POST manda cada QR lido, com o modo (entrada ou saída).
 */
async function handleCamera(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS)
    return res.end()
  }
  if (req.method !== 'POST' && req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'Use GET ou POST.' }, CORS)
  if (ADMIN_PASSWORD && !sameSecret(String(req.headers['x-senha'] ?? ''), ADMIN_PASSWORD)) {
    return sendJson(res, 401, { ok: false, error: 'Senha do painel incorreta.' }, CORS)
  }
  if (req.method === 'GET') {
    const camera = warehouse.state().device.camera ?? null
    return sendJson(
      res,
      200,
      { ok: true, ip: camera?.ip ?? null, online: cameraOnline(camera, Date.now()), lastSeenAt: camera?.lastSeenAt ?? null },
      { ...CORS, 'Cache-Control': 'no-store' },
    )
  }
  let data: { code?: unknown; mode?: unknown }
  try {
    data = JSON.parse(await readBody(req, 4096))
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Pedido inválido.' }, CORS)
  }
  const result = warehouse.handle({
    type: 'camera/read',
    code: String(data.code ?? ''),
    mode: data.mode === 'entrada' ? 'entrada' : 'saida',
  })
  sendJson(res, 200, result, CORS)
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

function serveStatic(pathname: string, res: ServerResponse, head: boolean) {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return send(res, 400, 'Endereço inválido', 'text/plain; charset=utf-8')
  }
  let target = normalize(join(DIST, decoded))
  if (target !== DIST && !target.startsWith(DIST + sep)) return send(res, 403, 'Proibido', 'text/plain; charset=utf-8')
  if (!existsSync(target) || statSync(target).isDirectory()) {
    if (extname(decoded)) return send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8')
    target = join(DIST, 'index.html') // rotas do site (React Router)
  }
  if (!existsSync(target)) return send(res, 503, 'O site ainda não foi gerado: rode npm run build.', 'text/plain; charset=utf-8')
  const cache = target.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, { 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream', 'Cache-Control': cache })
  if (head) return res.end()
  createReadStream(target).pipe(res)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (url.pathname === '/api/esp32') return handleDevice(url, res)
    if (url.pathname === '/api/camera') return await handleCamera(req, res)
    if (url.pathname === '/api/camera/ping') return handleCameraPing(url, res)
    if (url.pathname === '/api/saude') return send(res, 200, 'ok', 'text/plain')
    if (url.pathname.startsWith('/api/')) return send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8')
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido', 'text/plain; charset=utf-8')
    serveStatic(url.pathname, res, req.method === 'HEAD')
  } catch (error) {
    console.error(error)
    if (!res.headersSent) send(res, 500, 'Erro interno', 'text/plain; charset=utf-8')
  }
})

// ---------- WebSocket dos navegadores ----------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 5_000_000 })

wss.on('connection', (socket) => {
  const client: Client = { socket, admin: !ADMIN_PASSWORD, alive: true }
  clients.add(client)
  sendTo(client, { kind: 'hello', adminRequired: Boolean(ADMIN_PASSWORD) })
  sendTo(client, { kind: 'snapshot', state: warehouse.state() })

  socket.on('pong', () => {
    client.alive = true
  })
  socket.on('close', () => clients.delete(client))
  socket.on('message', (raw) => {
    let message: ClientMessage
    try {
      message = JSON.parse(String(raw))
    } catch {
      return
    }
    if (message.kind === 'auth') {
      client.admin = !ADMIN_PASSWORD || sameSecret(String(message.password ?? ''), ADMIN_PASSWORD)
      sendTo(client, { kind: 'auth', ok: client.admin })
      return
    }
    if (message.kind !== 'request' || typeof message.action?.type !== 'string') return
    let result: ActionResult
    if (!client.admin && !PUBLIC_ACTIONS.includes(message.action.type)) {
      result = { ok: false, error: 'Entre com a senha do painel para fazer isso.' }
    } else {
      try {
        result = warehouse.handle(message.action)
      } catch (error) {
        console.error('Ação com erro:', message.action.type, error)
        result = { ok: false, error: 'O servidor não conseguiu fazer essa ação.' }
      }
    }
    sendTo(client, { kind: 'response', id: String(message.id), result })
  })
})

// Mantém as conexões vivas e derruba as que pararam de responder.
setInterval(() => {
  for (const client of clients) {
    if (!client.alive) {
      client.socket.terminate()
      clients.delete(client)
      continue
    }
    client.alive = false
    client.socket.ping()
  }
}, 25_000)

function shutdown() {
  saveNow()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SmartStock ouvindo na porta ${PORT}`)
  console.log(`ESP32: ${SIMULATE ? 'simulado' : 'real, em /api/esp32'} · estado em ${STATE_FILE}`)
  if (!ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD não definida: o painel está aberto para qualquer um.')
  if (!DEVICE_TOKEN && !SIMULATE) console.warn('DEVICE_TOKEN não definida: qualquer um pode se passar pelo ESP32.')
})

import type { LedColor } from '../domain/types'

export const LED_COLORS: Record<LedColor, { label: string; meaning: string; hex: string; rgb: [number, number, number] }> = {
  vermelho: { label: 'Vermelho', meaning: 'sem estoque (o sensor não vê produto)', hex: '#FF5A5A', rgb: [255, 0, 0] },
  verde: { label: 'Verde', meaning: 'coleta: pedido para retirar', hex: '#36E28C', rgb: [0, 255, 0] },
  azul: { label: 'Azul', meaning: 'estoque no mínimo', hex: '#4C8DFF', rgb: [0, 0, 255] },
}

/** O que o servidor pede para cada nicho. O vermelho o ESP32 decide sozinho, pelo sensor. */
export interface NicheFlags {
  coleta: boolean
  minimo: boolean
}

/** O que o ESP32 informa a cada sincronização, na ordem dos LEDs (A1 = 0 ... C3 = 8). */
export interface DeviceReport {
  sensors: (boolean | null)[]
  shown: (LedColor | null)[]
  rssi: number | null
  uptimeS: number | null
  freeHeapKb: number | null
}

/** Mesma regra do firmware (`firmware/smartstock_esp32`): vermelho > verde > azul. */
export function ledColorFor(sensor: boolean | null, flags: NicheFlags | undefined): LedColor | null {
  if (sensor === false) return 'vermelho'
  if (flags?.coleta) return 'verde'
  if (flags?.minimo) return 'azul'
  return null
}

/*
 * Protocolo HTTP do ESP32, curto para ficar simples no firmware:
 *   GET /api/esp32?t=<token>&s=<sensores>&l=<LEDs>&rssi=-60&up=120&heap=180
 *     s: 9 caracteres, 1 = tem produto, 0 = vazio, ? = desconhecido
 *     l: 9 caracteres com a cor que cada LED está mostrando: r, v, a ou 0 (apagado)
 *   Resposta (texto): "<coleta>,<minimo>", cada um com 9 caracteres 1/0. Ex.: "100000000,000010000"
 */
const COLOR_CODE: Record<LedColor, string> = { vermelho: 'r', verde: 'v', azul: 'a' }
const CODE_COLOR: Record<string, LedColor> = { r: 'vermelho', v: 'verde', a: 'azul' }

export function encodeReport(report: DeviceReport) {
  return new URLSearchParams({
    s: report.sensors.map((sensor) => (sensor === null ? '?' : sensor ? '1' : '0')).join(''),
    l: report.shown.map((color) => (color ? COLOR_CODE[color] : '0')).join(''),
    rssi: String(report.rssi ?? ''),
    up: String(report.uptimeS ?? ''),
    heap: String(report.freeHeapKb ?? ''),
  })
}

const toNumber = (value: string | null) => (value && /^-?\d+$/.test(value) ? Number(value) : null)

export function decodeReport(params: URLSearchParams, size: number): DeviceReport {
  const s = params.get('s') ?? ''
  const l = params.get('l') ?? ''
  return {
    sensors: Array.from({ length: size }, (_, index) => (s[index] === '1' ? true : s[index] === '0' ? false : null)),
    shown: Array.from({ length: size }, (_, index) => CODE_COLOR[l[index]] ?? null),
    rssi: toNumber(params.get('rssi')),
    uptimeS: toNumber(params.get('up')),
    freeHeapKb: toNumber(params.get('heap')),
  }
}

export const encodeFlags = (flags: NicheFlags[]) =>
  `${flags.map((flag) => (flag.coleta ? '1' : '0')).join('')},${flags.map((flag) => (flag.minimo ? '1' : '0')).join('')}`

export function decodeFlags(text: string): NicheFlags[] {
  const [coleta = '', minimo = ''] = text.trim().split(',')
  return Array.from({ length: Math.max(coleta.length, minimo.length) }, (_, index) => ({
    coleta: coleta[index] === '1',
    minimo: minimo[index] === '1',
  }))
}

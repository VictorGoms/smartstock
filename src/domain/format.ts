const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateTime = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export const formatBRL = (cents: number) => brl.format(cents / 100)
export const formatRating = (rating: number) => rating.toFixed(1).replace('.', ',')
export const formatCount = (value: number) => value.toLocaleString('pt-BR')
export const formatTime = (ms: number) => time.format(ms)

export function splitBRL(cents: number) {
  const whole = Math.floor(cents / 100).toLocaleString('pt-BR')
  return { whole, decimals: String(cents % 100).padStart(2, '0') }
}
export const formatDateTime = (ms: number) => dateTime.format(ms)

export function formatUptime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) return `${seconds} s`
  const hours = Math.floor(minutes / 60)
  return hours < 1 ? `${minutes} min ${seconds % 60} s` : `${hours} h ${minutes % 60} min`
}

/** Aceita "54,90", "54.90" e "1.254,90". Devolve null quando não é um valor. */
export function parsePriceToCents(input: string): number | null {
  const text = input.replace(/\s|R\$/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(text)) return null
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text
  return Math.round(Number(normalized) * 100)
}

export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

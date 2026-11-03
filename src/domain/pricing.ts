import type { PaymentMethod, Product, ShippingMethod } from './types'

export const FREE_SHIPPING_CENTS = 9900

export const SHIPPING_OPTIONS: Record<ShippingMethod, { label: string; eta: string; cents: number }> = {
  normal: { label: 'Normal', eta: 'Chega em 3 a 5 dias úteis', cents: 1990 },
  expresso: { label: 'Expresso', eta: 'Chega em até 1 dia útil', cents: 2990 },
}

export const PAYMENT_OPTIONS: Record<PaymentMethod, { label: string; detail: string }> = {
  pix: { label: 'Pix', detail: 'Aprovação na hora' },
  cartao: { label: 'Cartão de crédito', detail: 'Em até 12x sem juros' },
  boleto: { label: 'Boleto', detail: 'Aprovação em até 2 dias úteis' },
}

export const hasFreeShipping = (cents: number) => cents >= FREE_SHIPPING_CENTS

export function shippingCost(method: ShippingMethod, subtotalCents: number) {
  if (method === 'normal' && hasFreeShipping(subtotalCents)) return 0
  return SHIPPING_OPTIONS[method].cents
}

export function discountPercent(product: Product) {
  if (!product.listPriceCents || product.listPriceCents <= product.priceCents) return 0
  return Math.round((1 - product.priceCents / product.listPriceCents) * 100)
}

export function installments(cents: number) {
  const times = cents >= 50000 ? 12 : cents >= 10000 ? 6 : cents >= 3000 ? 3 : 0
  return times ? { times, each: Math.round(cents / times) } : null
}

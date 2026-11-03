import { Package } from 'lucide-react'
import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import type { LedColor } from '../domain/types'
import { LED_COLORS } from '../iot/ledTransport'

export function useSurface(surface: 'shop' | 'admin', title: string) {
  useEffect(() => {
    document.documentElement.dataset.surface = surface
    document.title = title
  }, [surface, title])
}

export const ledStyle = (color: LedColor | null | undefined) =>
  ({ '--led': color ? LED_COLORS[color].hex : 'transparent' }) as CSSProperties

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true">
        <path d="M2 8.5 12 3l10 5.5v9L12 23 2 17.5z" fill="var(--accent)" />
        <path d="M2 8.5 12 14l10-5.5M12 14v9" fill="none" stroke="var(--on-accent)" strokeWidth="1.5" />
      </svg>
      <span className="font-label text-2xl font-semibold tracking-tight">SmartStock</span>
    </span>
  )
}

export function LedDot({ color }: { color: LedColor }) {
  return <span className="led-dot" style={ledStyle(color)} aria-hidden="true" />
}

export function ProductImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  if (!src) {
    return (
      <span className={`flex items-center justify-center bg-raised text-muted ${className ?? ''}`} role="img" aria-label={alt}>
        <Package className="size-1/3" aria-hidden="true" />
      </span>
    )
  }
  return <img src={src} alt={alt} loading="lazy" className={`object-contain ${className ?? ''}`} />
}

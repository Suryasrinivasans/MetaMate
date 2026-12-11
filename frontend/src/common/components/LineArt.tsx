import { useEffect, useRef } from 'react'
import type { Tone } from '@/common/lib/types'
import { initials } from '@/common/lib/format'
import { useReducedMotion } from '@/common/hooks/useReducedMotion'

export interface LineArtProps {
  tone: Tone
  /** Product name: used for initials when there is no logo. */
  name: string
  /** Optional logo (SVG/PNG/WebP URL). Its alpha becomes the line pattern. */
  logoUrl?: string
  /** Density of vertical lines. */
  cols?: number
  /** Animate a slow wave through the lines (off under reduced motion). */
  animated?: boolean
}

const cssVar = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()

/** Product artwork: the logo (or initials) rendered as vertical lines in the product's tone. Decorative. */
export function LineArt({ tone, name, logoUrl, cols = 40, animated = false }: LineArtProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    let raf = 0
    let mask: Uint8ClampedArray | null = null
    const W = 240, H = 240
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = W * dpr; cv.height = H * dpr
    const bg = cssVar(`--mm-tone-${tone}-bg`), fg = cssVar(`--mm-tone-${tone}-fg`)
    const buildMask = (draw: (m: CanvasRenderingContext2D) => void) => {
      const m = document.createElement('canvas'); m.width = W; m.height = H
      const mc = m.getContext('2d', { willReadFrequently: true })
      if (!mc) return
      draw(mc)
      mask = mc.getImageData(0, 0, W, H).data
    }
    const paint = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
      if (!mask) return
      const step = W / cols
      ctx.strokeStyle = fg; ctx.lineCap = 'round'
      for (let i = 0; i < cols; i++) {
        const x = Math.round(i * step + step / 2)
        for (let y = 6; y < H - 6; y += 3) {
          const a = mask[(y * W + x) * 4 + 3] / 255
          const wave = animated && !reduced ? 0.5 + 0.5 * Math.sin(i * 0.35 + y * 0.03 - t / 900) : 1
          const w = 0.35 + a * step * 0.62 * (0.75 + 0.25 * wave)
          ctx.globalAlpha = a > 0.05 ? 0.95 : 0.16
          ctx.lineWidth = a > 0.05 ? w : 0.6
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 2); ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }
    const loop = (t: number) => { paint(t); raf = requestAnimationFrame(loop) }
    const start = () => { if (animated && !reduced) raf = requestAnimationFrame(loop); else paint(0) }
    if (logoUrl) {
      const img = new Image(); img.crossOrigin = 'anonymous'
      img.onload = () => { buildMask((m) => { const s = Math.min(W / img.width, H / img.height) * 0.62; m.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s) }); start() }
      img.onerror = () => { buildMask(drawInitials); start() }
      img.src = logoUrl
    } else { buildMask(drawInitials); start() }
    function drawInitials(m: CanvasRenderingContext2D) {
      m.fillStyle = cssVar('--mm-ink') /* mask only: the alpha channel is read */
      m.font = `700 ${initials(name).length > 1 ? 104 : 132}px ${cssVar('--mm-font-display') || 'sans-serif'}`
      m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText(initials(name), W / 2, H / 2 + 6)
    }
    return () => cancelAnimationFrame(raf)
  }, [tone, name, logoUrl, cols, animated, reduced])
  return <canvas ref={ref} className="mm-lineart" aria-hidden style={{ width: '100%', height: '100%', display: 'block' }} />
}

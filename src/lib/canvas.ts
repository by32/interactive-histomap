import { useEffect, useState, type RefObject } from 'react'

/** the size of an element, in whole CSS pixels, kept up to date */
export function useSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ w: Math.round(width), h: Math.round(height) })
    })
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/** canvas sized for the screen's pixel density, cleared and scaled to CSS pixels */
export function prepare(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(scale, 0, 0, scale, 0, 0)
  return ctx
}

/**
 * The one hatch of the app: fine dark strokes, for land the two sources do not agree
 * on. Drawn at twice its size, so the strokes stay sharp on dense screens.
 */
export function hatchTile(): HTMLCanvasElement {
  const s = 14
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = s
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = 'rgba(20,24,29,0.32)'
  ctx.lineWidth = 1.7
  for (const d of [-s, 0, s]) {
    ctx.moveTo(d, s)
    ctx.lineTo(d + s, 0)
  }
  ctx.stroke()
  return canvas
}

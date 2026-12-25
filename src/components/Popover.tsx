import { useEffect, useRef, useState, type ReactNode } from 'react'

/** a button and the surface it opens; Escape or a press anywhere else puts it away */
export default function Popover({
  className,
  label,
  icon,
  children,
}: {
  className: string
  label: string
  icon: ReactNode
  children: (open: boolean, close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className={`${className}${open ? ' open' : ''}`} ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={label} title={label}>
        {icon}
      </button>
      {children(open, close)}
    </div>
  )
}

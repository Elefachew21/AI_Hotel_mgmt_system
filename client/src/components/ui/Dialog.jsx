import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const focusable = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Dialog({ open, onClose, children, titleId, ariaLabel, className = '', closeOnEscape = true, closeOnBackdrop = true }) {
  const panelRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    previousFocusRef.current = document.activeElement
    const first = panelRef.current?.querySelector(focusable)
    ;(first || panelRef.current)?.focus()
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && closeOnEscape) onCloseRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previousFocusRef.current?.focus) previousFocusRef.current.focus()
    }
  }, [open, closeOnEscape])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className="dialog-backdrop fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-deep-plum/40 p-4" role="presentation" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose() }}>
      <section ref={panelRef} tabIndex="-1" className={`dialog-panel max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded-card border border-border bg-white shadow-elevated outline-none ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-label={ariaLabel}>
        {children}
      </section>
    </div>,
    document.body,
  )
}

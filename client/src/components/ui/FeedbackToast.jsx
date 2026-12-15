import { createPortal } from 'react-dom'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

const toneStyles = {
  success: { icon: CheckCircle2, container: 'border-success/25 bg-success-soft text-success-dark' },
  error: { icon: AlertCircle, container: 'border-danger/25 bg-danger-soft text-danger' },
  warning: { icon: AlertCircle, container: 'border-warning/30 bg-warning-soft text-warning-dark' },
  info: { icon: Info, container: 'border-info/25 bg-info-soft text-info-dark' },
}

export default function FeedbackToast({ message, tone = 'info', onDismiss, actionLabel, onAction }) {
  if (!message || typeof document === 'undefined') return null

  const style = toneStyles[tone] || toneStyles.info
  const Icon = style.icon

  return createPortal(
    <div className="feedback-toast-viewport" aria-live={tone === 'error' ? 'assertive' : 'polite'}>
      <div className={`feedback-toast flex items-start gap-3 rounded-card border px-4 py-3 shadow-elevated ${style.container}`} role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}>
        <Icon className="mt-0.5 shrink-0" size={18} aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm leading-5">{message}</p>
        {actionLabel && onAction && <button type="button" onClick={onAction} className="shrink-0 text-sm font-semibold underline underline-offset-2">{actionLabel}</button>}
        {onDismiss && <button type="button" onClick={onDismiss} className="shrink-0 rounded-control p-1 hover:bg-black/5" aria-label="Dismiss notification"><X size={16} /></button>}
      </div>
    </div>,
    document.body,
  )
}

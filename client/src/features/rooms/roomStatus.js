export const ROOM_STATUS_STYLES = {
  AVAILABLE: 'border-success/25 bg-success-soft text-success-dark',
  OCCUPIED: 'border-info/25 bg-info-soft text-info-dark',
  RESERVED: 'border-secondary/25 bg-purple-50 text-secondary',
  DIRTY: 'border-warning/25 bg-warning-soft text-warning-dark',
  CLEANING: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  OUT_OF_SERVICE: 'border-danger/25 bg-danger-soft text-danger-dark',
}

export const roomStatusClass = (status) => ROOM_STATUS_STYLES[status] || 'border-border bg-surface-muted text-text-secondary'

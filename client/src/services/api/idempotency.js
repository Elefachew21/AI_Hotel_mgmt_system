export const createIdempotencyKey = (prefix = 'operation') => {
  const uniquePart = globalThis.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(36).slice(2)}`

  return `${prefix}-${uniquePart}`
}

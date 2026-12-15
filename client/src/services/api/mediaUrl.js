import { API_BASE_URL } from './apiConfig'

export function resolveMediaUrl(url) {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url

  const normalizedBase = API_BASE_URL.replace(/\/$/, '')
  if (url.startsWith('/api/')) {
    return normalizedBase.endsWith('/api')
      ? `${normalizedBase.slice(0, -4)}${url}`
      : `${normalizedBase}${url}`
  }

  return `${normalizedBase}${url.startsWith('/') ? '' : '/'}${url}`
}

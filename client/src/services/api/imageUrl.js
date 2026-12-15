import { resolveMediaUrl } from './mediaUrl'

export function resolveImageUrl(image) {
  if (!image) return ''
  return resolveMediaUrl(image.url || image.variants?.find((variant) => variant.purpose === 'DISPLAY')?.url || image.variants?.[0]?.url)
}

const publicRoutes = {
  '/': ['homeTitle', 'homeDescription'],
  '/about': ['aboutTitle', 'aboutDescription'],
  '/rooms': ['roomsTitle', 'roomsDescription'],
  '/restaurant': ['restaurantTitle', 'restaurantDescription'],
  '/food': ['foodTitle', 'foodDescription'],
  '/facilities': ['facilitiesTitle', 'facilitiesDescription'],
  '/services': ['servicesTitle', 'servicesDescription'],
  '/gallery': ['galleryTitle', 'galleryDescription'],
  '/contact': ['contactTitle', 'contactDescription'],
  '/reviews': ['reviewsTitle', 'reviewsDescription'],
}

const privatePrefixes = [
  '/restaurant/order/',
  '/restaurant/checkout/',
  '/restaurant/orders/',
  '/restaurant/reservations/',
  '/inquiries/',
  '/guest',
  '/book',
  '/staff',
  '/payment/',
  '/group-payment/',
  '/staff-payment/',
  '/restaurant/payment/',
  '/login',
  '/register',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/forbidden',
]

const normalizePath = (pathname) => {
  if (!pathname || pathname === '/') return '/'
  const normalized = pathname.replace(/\/+$/, '')
  return normalized || '/'
}

export function getSeoRoute(pathname) {
  const path = normalizePath(pathname)
  const publicRoute = publicRoutes[path]
  if (publicRoute) return { kind: 'public', titleKey: publicRoute[0], descriptionKey: publicRoute[1] }
  if (privatePrefixes.some((prefix) => path === prefix.replace(/\/$/, '') || path.startsWith(prefix))) {
    return { kind: 'private', titleKey: 'privateTitle', descriptionKey: 'privateDescription' }
  }
  return { kind: 'private', titleKey: 'privateTitle', descriptionKey: 'privateDescription' }
}

export function getConfiguredSiteUrl() {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL?.trim()
  if (!configured) return ''
  try {
    const url = new URL(configured)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return ''
    return url.origin
  } catch {
    return ''
  }
}

export { normalizePath }

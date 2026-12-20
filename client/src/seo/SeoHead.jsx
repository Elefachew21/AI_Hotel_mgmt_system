import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from '../i18n'
import { getConfiguredSiteUrl, getSeoRoute, normalizePath } from './seoConfig'

const MANAGED_ATTRIBUTE = 'data-getheva-seo'

function removeManagedMetadata() {
  document.head.querySelectorAll(`[${MANAGED_ATTRIBUTE}]`).forEach((element) => element.remove())
}

function addMeta(attribute, value, content) {
  if (!content) return
  const element = document.createElement('meta')
  element.setAttribute(attribute, value)
  element.setAttribute('content', content)
  element.setAttribute(MANAGED_ATTRIBUTE, 'true')
  document.head.appendChild(element)
}

function addLink(rel, href) {
  if (!href) return
  const element = document.createElement('link')
  element.setAttribute('rel', rel)
  element.setAttribute('href', href)
  element.setAttribute(MANAGED_ATTRIBUTE, 'true')
  document.head.appendChild(element)
}

function addJsonLd(value) {
  const element = document.createElement('script')
  element.type = 'application/ld+json'
  element.textContent = JSON.stringify(value)
  element.setAttribute(MANAGED_ATTRIBUTE, 'true')
  document.head.appendChild(element)
}

export default function SeoHead() {
  const { pathname } = useLocation()
  const { t } = useTranslation()

  useEffect(() => {
    const route = getSeoRoute(pathname)
    const title = t(`seo.${route.titleKey}`)
    const description = t(`seo.${route.descriptionKey}`)
    const siteUrl = getConfiguredSiteUrl()
    const normalizedPath = normalizePath(pathname)
    const canonicalUrl = siteUrl ? `${siteUrl}${normalizedPath === '/' ? '/' : normalizedPath}` : ''

    removeManagedMetadata()
    document.title = title
    addMeta('name', 'description', description)
    addMeta('name', 'robots', route.kind === 'public' ? 'index, follow' : 'noindex, nofollow')
    addMeta('property', 'og:title', title)
    addMeta('property', 'og:description', description)
    addMeta('property', 'og:type', 'website')
    addMeta('property', 'og:site_name', 'Gethéva Hotel')
    addMeta('property', 'og:url', canonicalUrl)
    addMeta('name', 'twitter:card', 'summary')
    addMeta('name', 'twitter:title', title)
    addMeta('name', 'twitter:description', description)
    if (siteUrl && normalizedPath === '/') {
      addJsonLd({ '@context': 'https://schema.org', '@type': 'Hotel', name: 'Gethéva Hotel', url: canonicalUrl })
    }
    if (siteUrl && normalizedPath === '/restaurant') {
      addJsonLd({ '@context': 'https://schema.org', '@type': 'Restaurant', name: 'Gethéva Restaurant', url: canonicalUrl })
    }
    addLink('canonical', canonicalUrl)

    return removeManagedMetadata
  }, [pathname, t])

  return null
}

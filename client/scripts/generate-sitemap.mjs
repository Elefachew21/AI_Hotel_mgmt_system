import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const publicRoutes = ['/', '/about', '/rooms', '/restaurant', '/food', '/facilities', '/services', '/gallery', '/contact', '/reviews']
const configured = process.env.VITE_PUBLIC_SITE_URL?.trim()

function getSiteUrl(value) {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return ''
    return url.origin
  } catch {
    return ''
  }
}

const siteUrl = getSiteUrl(configured)
const outputPath = resolve(process.env.SITEMAP_OUTPUT || 'public/sitemap.xml')

if (!siteUrl) {
  console.log('No verified VITE_PUBLIC_SITE_URL configured; no production sitemap was generated.')
  process.exit(0)
}

const escapeXml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
const urls = publicRoutes.map((route) => `  <url><loc>${escapeXml(`${siteUrl}${route === '/' ? '/' : route}`)}</loc></url>`).join('\n')
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, sitemap, 'utf8')
console.log(`Generated ${publicRoutes.length} public routes in ${outputPath}`)

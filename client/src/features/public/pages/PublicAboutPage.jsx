import { useEffect, useState } from 'react'
import { ArrowRight, HeartHandshake } from 'lucide-react'
import { Link } from 'react-router-dom'
import PublicHeader from '../components/PublicHeader'
import PublicImageOverlayCard from '../components/PublicImageOverlayCard'
import ScrollReveal from '../../../components/ui/ScrollReveal'
import { useListPublicContentQuery } from '../../content/contentApi'
import { resolveImageUrl } from '../../../services/api/imageUrl'
import { useTranslation } from '../../../i18n'

const sections = ['about', 'facilities', 'services', 'gallery']

function MediaCard({ item }) {
  const [failed, setFailed] = useState(false)
  return <PublicImageOverlayCard src={failed ? null : resolveImageUrl(item.image)} alt={item.altText || item.name || item.title} title={item.name || item.title} category={item.category} description={item.description || item.caption} onImageError={() => setFailed(true)} />
}

export default function PublicAboutPage() {
  const { t } = useTranslation()
  const [activeSection, setActiveSection] = useState('about')
  const facilitiesQuery = useListPublicContentQuery('facilities')
  const servicesQuery = useListPublicContentQuery('services')
  const galleryQuery = useListPublicContentQuery('gallery')
  const facilities = facilitiesQuery.data?.data?.items || []
  const services = servicesQuery.data?.data?.items || []
  const gallery = galleryQuery.data?.data?.items || []
  const sectionItems = { facilities, services, gallery }

  useEffect(() => {
    const elements = sections.map((id) => document.getElementById(id)).filter(Boolean)
    if (!elements.length || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (visible) setActiveSection(visible.target.id)
    }, { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35, 0.7] })
    elements.forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  const sectionError = (query) => query.isError && <div className="rounded-control border border-danger/30 bg-danger-soft p-4 text-sm text-danger-dark">{t('content.publicError')}</div>
  return <main className="min-h-screen bg-app-bg text-text"><PublicHeader /><section id="about" className="scroll-mt-24 border-b border-border bg-white"><div className="mx-auto max-w-7xl px-5 py-16 md:px-10 md:py-24"><div className="max-w-3xl"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('publicAbout.eyebrow')}</p><h1 className="mt-3 font-heading text-4xl font-bold leading-tight text-brand md:text-6xl">{t('publicAbout.title')}</h1><p className="mt-6 text-base leading-8 text-text-secondary md:text-lg">{t('publicAbout.intro')}</p></div><nav className="mt-10 flex flex-wrap gap-2" aria-label={t('public.primaryNavigation')}>{sections.map((section) => <a key={section} href={`#${section}`} onClick={() => setActiveSection(section)} className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${activeSection === section ? 'bg-brand text-white' : 'border border-border bg-white text-brand hover:bg-brand-soft'}`}>{section === 'about' ? t('public.about') : section === 'facilities' ? t('public.facilities') : section === 'services' ? t('public.services') : t('public.gallery')}</a>)}</nav></div></section><ScrollReveal><section className="mx-auto grid max-w-7xl gap-6 px-5 py-14 md:grid-cols-2 md:px-10 md:py-20"><article className="rounded-card bg-deep-plum p-7 text-white shadow-elevated md:p-10"><HeartHandshake className="text-champagne" size={32} aria-hidden="true" /><h2 className="mt-6 font-heading text-2xl font-bold">{t('publicAbout.philosophyTitle')}</h2><p className="mt-4 text-sm leading-7 text-white/80">{t('publicAbout.philosophyText')}</p></article><article className="rounded-card border border-border bg-white p-7 shadow-card md:p-10"><p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">{t('publicAbout.experienceTitle')}</p><p className="mt-4 text-sm leading-7 text-text-secondary">{t('publicAbout.experienceText')}</p><Link to="/contact" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand hover:underline">{t('publicAbout.contactLink')} <ArrowRight size={16} /></Link></article></section></ScrollReveal>
    {['facilities', 'services', 'gallery'].map((resource) => <ScrollReveal key={resource} delay={resource === 'services' ? 80 : 0}><section id={resource} className="scroll-mt-24 border-t border-border bg-brand-soft px-5 py-14 md:px-10 md:py-20"><div className="mx-auto max-w-7xl"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('content.publicEyebrow')}</p><h2 className="mt-2 font-heading text-3xl font-bold text-brand md:text-4xl">{resource === 'facilities' ? t('content.facilitiesTitle') : resource === 'services' ? t('content.servicesTitle') : t('gallery.title')}</h2></div><Link to={`/${resource}`} className="text-sm font-semibold text-brand underline underline-offset-4">{resource === 'gallery' ? t('gallery.title') : t('content.edit')}</Link></div>{sectionItems[resource].length === 0 && !({ facilities: facilitiesQuery, services: servicesQuery, gallery: galleryQuery })[resource].isLoading && <p className="mt-8 rounded-card border border-border bg-white p-8 text-center text-sm text-text-muted">{resource === 'gallery' ? t('gallery.empty') : t('content.publicEmpty')}</p>}{({ facilities: facilitiesQuery, services: servicesQuery, gallery: galleryQuery })[resource].isLoading && <p className="mt-8 text-sm text-text-muted" role="status">{resource === 'gallery' ? t('gallery.loading') : t('content.publicLoading')}</p>}{sectionError(({ facilities: facilitiesQuery, services: servicesQuery, gallery: galleryQuery })[resource])}{sectionItems[resource].length > 0 && <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">{sectionItems[resource].slice(0, 6).map((item) => <MediaCard key={item._id || item.name || item.title} item={item} gallery={resource === 'gallery'} />)}</div>}</div></section></ScrollReveal>)}
    <ScrollReveal><footer className="bg-deep-plum px-5 py-8 text-white md:px-10"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-sm"><span className="font-heading font-semibold">Gethéva Hotel</span><Link to="/" className="text-champagne hover:underline">{t('publicSections.returnHome')}</Link></div></footer></ScrollReveal>
  </main>
}

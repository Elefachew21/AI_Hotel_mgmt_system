import { ArrowRight, Clock3, MapPin, UtensilsCrossed } from 'lucide-react'
import PublicHeader from '../components/PublicHeader'
import PublicImageOverlayCard from '../components/PublicImageOverlayCard'
import { useGetPublicMenuQuery } from '../publicRestaurantApi'
import { useListPublicContentQuery } from '../../content/contentApi'
import { resolveImageUrl } from '../../../services/api/imageUrl'
import { useTranslation } from '../../../i18n'
import { useState } from 'react'

function RestaurantImage({ profile }) {
  const [failed, setFailed] = useState(false)
  const url = resolveImageUrl(profile?.image)
  return <PublicImageOverlayCard src={failed ? null : url} alt={profile?.name} title={profile?.name} description={profile?.shortDescription || profile?.description} onImageError={() => setFailed(true)} />
}

function MenuHighlightCard({ item }) {
  const [failed, setFailed] = useState(false)
  const url = resolveImageUrl(item.image)
  return <PublicImageOverlayCard src={failed ? null : url} alt={item.name} title={item.name} category={item.category} description={item.description} onImageError={() => setFailed(true)} />
}

export default function PublicRestaurantPage() {
  const { t } = useTranslation()
  const { data: profileData, isLoading: profileLoading, isError: profileError, refetch: refetchProfile } = useListPublicContentQuery('restaurant')
  const { data: menuData, isLoading: menuLoading, isError: menuError, refetch: refetchMenu } = useGetPublicMenuQuery()
  const profile = profileData?.data?.items?.[0]
  const items = menuData?.data?.menuItems || []
  const loading = profileLoading || menuLoading
  const error = profileError || menuError
  return <main className="min-h-screen bg-app-bg text-text"><PublicHeader /><section className="mx-auto max-w-7xl px-5 py-14 md:px-10 md:py-20"><div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{profile?.name || t('publicRestaurant.eyebrow')}</p><h1 className="mt-3 font-heading text-4xl font-bold text-brand md:text-6xl">{profile?.name || t('publicRestaurant.title')}</h1>{profile?.shortDescription && <p className="mt-5 max-w-2xl text-base leading-7 text-text-secondary">{profile.shortDescription}</p>}{!profile && !loading && <p className="mt-5 max-w-2xl text-base leading-7 text-text-secondary">{t('publicRestaurant.empty')}</p>}<a href="#food" className="mt-8 inline-flex items-center gap-2 rounded-control bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2">{t('publicRestaurant.viewMenu')} <ArrowRight size={17} /></a></div><div className="overflow-hidden rounded-card bg-deep-plum shadow-elevated">{profile ? <RestaurantImage profile={profile} /> : <div className="flex min-h-64 items-center justify-center p-10 text-center text-white"><div><UtensilsCrossed className="mx-auto text-champagne" size={48} aria-hidden="true" /><p className="mt-5 font-heading text-2xl font-semibold">{t('publicRestaurant.experience')}</p><p className="mt-2 text-sm text-white/75">{t('publicRestaurant.experienceText')}</p></div></div>}</div></div>{profile && <section className="mt-12 grid gap-6 md:grid-cols-2"><div className="rounded-card border border-border bg-white p-7 shadow-card"><h2 className="font-heading text-2xl font-bold text-brand">{t('publicRestaurant.aboutTitle')}</h2>{profile.description && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-text-secondary">{profile.description}</p>}{profile.cuisine && <p className="mt-5 text-sm font-semibold text-brand">{profile.cuisine}</p>}{profile.highlights?.length > 0 && <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-text-secondary">{profile.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>}</div><div className="space-y-4 rounded-card border border-border bg-white p-7 shadow-card">{profile.openingHours && <p className="flex gap-3 text-sm text-text-secondary"><Clock3 className="shrink-0 text-brand" size={19} aria-hidden="true" /><span>{profile.openingHours}</span></p>}{profile.location && <p className="flex gap-3 text-sm text-text-secondary"><MapPin className="shrink-0 text-brand" size={19} aria-hidden="true" /><span>{profile.location}</span></p>}{profile.contact && <p className="text-sm text-text-secondary">{profile.contact}</p>}</div></section>}<section id="food" className="scroll-mt-24 mt-16 rounded-card border border-border bg-white p-7 shadow-card md:p-10"><h2 className="font-heading text-2xl font-bold text-brand">{t('publicRestaurant.menuHighlights')}</h2>{loading && <p className="mt-4 text-sm text-text-muted" role="status">{t('publicRestaurant.loading')}</p>}{error && <div className="mt-4"><p className="text-sm text-danger-dark">{t('publicRestaurant.error')}</p><button type="button" onClick={() => { refetchProfile(); refetchMenu() }} className="mt-3 text-sm font-semibold text-brand underline">{t('publicRestaurant.tryAgain')}</button></div>}{!loading && !error && items.length === 0 && <p className="mt-4 text-sm text-text-muted">{t('publicRestaurant.empty')}</p>}{!loading && !error && items.length > 0 && <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{items.slice(0, 6).map((item) => <MenuHighlightCard key={item._id || item.name} item={item} />)}</div>}</section></section></main>
}

import { useState } from 'react'
import PublicHeader from '../components/PublicHeader'
import { useTranslation } from '../../../i18n'
import { useListPublicReviewsQuery } from '../reviewApi'

const tabs = [['ALL', 'reviews.allReviews'], ['HOTEL', 'reviews.hotelStays'], ['RESTAURANT', 'reviews.restaurantDining']]

export default function PublicReviewsPage() {
  const { t } = useTranslation()
  const [kind, setKind] = useState('ALL')
  const { data, isLoading, isError, refetch } = useListPublicReviewsQuery({ page: 1, limit: 10, kind })
  const payload = data?.data
  const total = payload?.summary?.total || 0
  const sourceLabel = (type) => type === 'RESTAURANT' ? t('reviews.restaurantDining') : t('reviews.hotelStays')
  return <main className="min-h-screen bg-app-bg text-text"><PublicHeader /><section className="mx-auto max-w-5xl px-5 py-14 md:px-10 md:py-20"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('reviews.eyebrow')}</p><h1 className="mt-3 font-heading text-4xl font-bold text-brand">{t('reviews.title')}</h1><div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label={t('reviews.category')}>
    {tabs.map(([value, label]) => <button type="button" key={value} role="tab" aria-selected={kind === value} onClick={() => setKind(value)} className={`rounded-control px-4 py-2 text-sm font-semibold ${kind === value ? 'bg-brand text-white' : 'border border-border bg-white text-brand'}`}>{t(label)}</button>)}
  </div>{isLoading && <p className="mt-8" role="status">{t('reviews.loading')}</p>}{isError && <div className="mt-8 rounded-card bg-danger-soft p-5 text-danger"><p>{t('reviews.error')}</p><button type="button" onClick={refetch} className="mt-3 font-semibold underline">{t('reviews.retry')}</button></div>}{!isLoading && !isError && <>{total > 0 && <section className="mt-8 rounded-card bg-deep-plum p-6 text-white"><p className="text-4xl font-bold">{payload.summary.average?.toFixed(1) || '—'} / 5</p><p className="mt-2 text-white/70">{total} {t('reviews.approved')}</p></section>}<div className="mt-8 space-y-4">{!total ? <p className="rounded-card border border-border bg-white p-8 text-center text-text-muted">{t('reviews.empty')}</p> : payload.items.map((review) => <article key={review._id} className="rounded-card border border-border bg-white p-6 shadow-card"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-semibold text-brand">{review.guestName}</h2><span className="mt-1 inline-flex rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{sourceLabel(review.targetType)}</span></div><span aria-label={`${review.rating} out of 5 stars`} className="text-champagne-dark">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span></div><p className="mt-4 leading-7 text-text-secondary">{review.comment}</p></article>)}</div></>}</section></main>
}

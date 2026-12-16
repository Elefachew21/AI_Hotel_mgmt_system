import { useState } from 'react'
import { useTranslation } from '../../../i18n'
import { useSubmitRestaurantReviewMutation } from '../reviewApi'

const fields = [
  ['rating', 'rating'],
  ['foodQuality', 'foodQuality'],
  ['service', 'service'],
  ['experience', 'experience'],
]

export default function RestaurantReviewForm({ trackingToken }) {
  const { t } = useTranslation()
  const [submit, state] = useSubmitRestaurantReviewMutation()
  const [form, setForm] = useState({ rating: 5, foodQuality: 5, service: 5, experience: 5, comment: '' })
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const onSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    try {
      await submit({ trackingToken, ...form, ...Object.fromEntries(fields.map(([key]) => [key, Number(form[key])])) }).unwrap()
      setSubmitted(true)
      setMessage(t('restaurantReview.submitted'))
    } catch (error) {
      setMessage(error?.data?.message || t('restaurantReview.error'))
    }
  }

  if (submitted) return <section className="rounded-card border border-border bg-white p-5 shadow-card md:p-7"><p className="font-heading text-xl font-bold text-brand">{t('restaurantReview.title')}</p><p className="mt-3 text-sm text-text-secondary" role="status">{message}</p></section>

  return <section className="rounded-card border border-border bg-white p-5 shadow-card md:p-7">
    <p className="text-xs font-bold uppercase tracking-[0.18em] text-champagne-dark">{t('restaurantReview.completed')}</p>
    <h2 className="mt-2 font-heading text-xl font-bold text-brand">{t('restaurantReview.title')}</h2>
    <p className="mt-2 text-sm text-text-secondary">{t('restaurantReview.description')}</p>
    <form onSubmit={onSubmit} className="mt-5 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([key, label]) => <label key={key}><span className="mb-1 block text-sm font-semibold">{t(`restaurantReview.${label}`)}{key !== 'rating' && <span className="ml-1 text-xs font-normal text-text-muted">({t('restaurantReview.optional')})</span>}</span><select value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5" aria-label={t(`restaurantReview.${label}`)}>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}</select></label>)}
      </div>
      <label className="block"><span className="mb-1 block text-sm font-semibold">{t('restaurantReview.comment')}</span><textarea required minLength={10} maxLength={2000} rows="4" value={form.comment} onChange={(event) => setForm({ ...form, comment: event.target.value })} placeholder={t('restaurantReview.placeholder')} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5" /></label>
      {message && <p className="rounded-control bg-danger-soft p-3 text-sm text-danger-dark" role="alert">{message}</p>}
      <button type="submit" disabled={state.isLoading} className="rounded-control bg-brand px-5 py-3 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">{state.isLoading ? t('restaurantReview.submitting') : t('restaurantReview.submit')}</button>
    </form>
  </section>
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from '../../../i18n'
import { useListMyReviewsQuery, useSubmitReviewMutation } from '../../public/reviewApi'
import { useListGuestReservationsQuery } from '../guestReservationApi'

const categoryFields = [['cleanliness', 'Cleanliness'], ['roomExperience', 'Room experience'], ['service', 'Hotel and staff service'], ['experience', 'Overall hotel experience']]

export default function GuestReviewsPage() {
  const { t } = useTranslation()
  const { data: reservationsData, isLoading: reservationsLoading, isError: reservationsError, refetch: refetchReservations } = useListGuestReservationsQuery({ page: 1, limit: 100 })
  const { data, isLoading, isError, refetch } = useListMyReviewsQuery()
  const [submit, state] = useSubmitReviewMutation()
  const [form, setForm] = useState({ reservationId: '', rating: 5, cleanliness: 5, roomExperience: 5, service: 5, experience: 5, comment: '' })
  const [message, setMessage] = useState('')
  const reviews = data?.data?.reviews || []
  const reservations = reservationsData?.data?.reservations || []
  const reviewed = new Set(reviews.map((review) => String(review.reservation?._id || review.reservation)))
  const eligible = reservations.filter((reservation) => reservation.status === 'CHECKED_OUT' && !reviewed.has(String(reservation._id)))
  const onSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    try {
      await submit({ ...form, rating: Number(form.rating), cleanliness: Number(form.cleanliness), roomExperience: Number(form.roomExperience), service: Number(form.service), experience: Number(form.experience) }).unwrap()
      setForm({ reservationId: '', rating: 5, cleanliness: 5, roomExperience: 5, service: 5, experience: 5, comment: '' })
      setMessage(t('reviews.submitted'))
      refetch()
      refetchReservations()
    } catch (error) {
      setMessage(error?.data?.message || t('reviews.submitError'))
    }
  }
  return <div className="space-y-6">
    <div><p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">{t('reviews.myEyebrow')}</p><h1 className="mt-1 font-heading text-3xl font-bold text-brand">{t('reviews.myTitle')}</h1><p className="mt-2 text-sm text-text-secondary">{t('reviews.myDescription')}</p></div>
    {reservationsLoading && <p className="rounded-card border border-border bg-surface p-6 text-sm text-text-muted" role="status">Loading completed stays...</p>}
    {reservationsError && <div className="rounded-card bg-danger-soft p-5 text-danger" role="alert"><p>Completed stays could not be loaded.</p><button type="button" onClick={refetchReservations} className="mt-2 underline">Try again</button></div>}
    {eligible.length > 0 && <form onSubmit={onSubmit} className="rounded-card border border-border bg-surface p-6 shadow-card"><h2 className="font-heading text-xl font-bold text-brand">{t('reviews.write')}</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><label><span className="mb-1 block text-sm font-semibold">{t('reviews.completedStay')}</span><select required value={form.reservationId} onChange={(event) => setForm({ ...form, reservationId: event.target.value })} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5"><option value="">{t('reviews.selectReservation')}</option>{eligible.map((reservation) => <option key={reservation._id} value={reservation._id}>{reservation.reservationNumber || reservation._id}</option>)}</select></label><label><span className="mb-1 block text-sm font-semibold">{t('reviews.rating')}</span><select value={form.rating} onChange={(event) => setForm({ ...form, rating: event.target.value })} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5">{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}</select></label></div><div className="mt-4 grid gap-4 sm:grid-cols-2">{categoryFields.map(([key, label]) => <label key={key}><span className="mb-1 block text-sm font-semibold">{label}</span><select value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5">{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}</select></label>)}</div><label className="mt-4 block"><span className="mb-1 block text-sm font-semibold">{t('reviews.review')}</span><textarea required minLength={10} maxLength={2000} rows="5" value={form.comment} onChange={(event) => setForm({ ...form, comment: event.target.value })} className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5" /></label><button type="submit" disabled={state.isLoading} className="mt-4 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-deep-plum disabled:opacity-50">{state.isLoading ? t('reviews.submitting') : t('reviews.submit')}</button>{message && <p className="mt-3 text-sm text-success" role="status">{message}</p>}</form>}
    {isLoading ? <p role="status">{t('reviews.loadingMine')}</p> : isError ? <div className="rounded-card bg-danger-soft p-5 text-danger"><p>{t('reviews.mineError')}</p><button type="button" onClick={refetch} className="mt-2 underline">{t('reviews.tryAgain')}</button></div> : <section className="space-y-3">{reviews.length === 0 ? <div className="rounded-card border border-border bg-surface p-8 text-center text-text-muted"><p>{eligible.length === 0 ? t('reviews.noEligible') : t('reviews.noSubmitted')}</p>{eligible.length === 0 && <Link to="/guest/reservations" className="mt-4 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">My Reservations</Link>}</div> : reviews.map((review) => <article key={review._id} className="rounded-card border border-border bg-surface p-5 shadow-card"><div className="flex flex-wrap justify-between gap-3"><h2 className="font-semibold text-text">{review.reservation?.reservationNumber || t('reviews.completedStay')}</h2><span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">{review.status}</span></div><p className="mt-2 text-sm text-champagne" aria-label={`${review.rating} / 5`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</p><p className="mt-3 text-sm leading-6 text-text-secondary">{review.comment}</p></article>)}</section>}
  </div>
}

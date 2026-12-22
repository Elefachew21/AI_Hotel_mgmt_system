import { Link, useParams } from 'react-router-dom'
import PublicHeader from '../components/PublicHeader'
import { useGetPublicRestaurantTableReservationQuery } from '../publicRestaurantApi'
import { useTranslation } from '../../../i18n'

export default function PublicRestaurantReservationPage() {
  const { t } = useTranslation()
  const { token } = useParams()
  const { data, isLoading, isError, refetch } = useGetPublicRestaurantTableReservationQuery(token)
  const reservation = data?.data?.reservation
  return <main className="min-h-screen bg-app-bg text-text"><PublicHeader /><section className="mx-auto max-w-xl px-5 py-16"><div className="rounded-card border border-border bg-white p-8 shadow-card">{isLoading && <p role="status" className="text-sm text-text-muted">Loading reservation…</p>}{isError && <div><p className="text-sm text-danger-dark">Reservation details could not be loaded.</p><button type="button" onClick={refetch} className="mt-4 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white">{t('common.tryAgain')}</button></div>}{reservation && <><p className="text-xs font-bold uppercase tracking-[0.16em] text-champagne-dark">{t('publicRestaurant.reservationStatus')}</p><h1 className="mt-2 font-heading text-3xl font-bold text-brand">{reservation.reservationNumber}</h1><p className="mt-4 text-text-secondary">{reservation.reservationDate} at {reservation.reservationTime} · {reservation.partySize} guests</p><p className="mt-2 font-semibold text-brand">{reservation.status}</p>{reservation.status === 'REJECTED' && reservation.rejectionReason && <p className="mt-3 text-sm text-danger-dark">{reservation.rejectionReason}</p>}{reservation.status === 'CONFIRMED' && reservation.table?.publicToken && <Link to={`/restaurant/order/${reservation.table.publicToken}`} className="mt-6 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">{t('publicRestaurant.orderAtTable')}</Link>}</>}</div></section></main>
}

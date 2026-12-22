import { useState } from 'react';
import {
  useListRestaurantTableReservationsQuery,
  useUpdateRestaurantTableReservationMutation,
} from '../restaurantWorkflowApi';
import { useTranslation } from '../../../i18n';

const statuses = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'];

export default function RestaurantTableReservationsPanel() {
  const { t } = useTranslation();
  const [status, setStatus] = useState('PENDING');
  const [rejectionTarget, setRejectionTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [feedback, setFeedback] = useState({ message: '', error: false });
  const { data, isLoading, isError, refetch } = useListRestaurantTableReservationsQuery(status);
  const [update, updateState] = useUpdateRestaurantTableReservationMutation();
  const reservations = data?.data?.reservations || [];

  const updateReservation = async (reservation, nextStatus, reason) => {
    setFeedback({ message: '', error: false });
    try {
      await update({ id: reservation._id, status: nextStatus, ...(reason ? { rejectionReason: reason } : {}) }).unwrap();
      setFeedback({ message: t(nextStatus === 'CONFIRMED' ? 'restaurantReservations.confirmedMessage' : 'restaurantReservations.rejectedMessage'), error: false });
      setRejectionTarget(null);
      setRejectionReason('');
      await refetch();
    } catch (error) {
      setFeedback({ message: error?.data?.message || t('restaurantReservations.updateError'), error: true });
      await refetch();
    }
  };

  const submitRejection = async (event) => {
    event.preventDefault();
    const reason = rejectionReason.trim();
    if (!rejectionTarget || reason.length < 3) {
      setFeedback({ message: t('restaurantReservations.reasonRequired'), error: true });
      return;
    }
    await updateReservation(rejectionTarget, 'REJECTED', reason);
  };

  return (
    <section className="space-y-4 rounded-card border border-border bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">{t('restaurantReservations.eyebrow')}</p>
          <h2 className="mt-1 font-heading text-2xl font-bold text-text">{t('restaurantReservations.panelTitle')}</h2>
        </div>
        <label className="text-sm font-semibold text-text">
          <span className="sr-only">{t('restaurantReservations.filterLabel')}</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-control border border-border bg-white px-3 py-2">
            {statuses.map((item) => <option key={item} value={item}>{t(`restaurantReservations.${item.toLowerCase()}`)}</option>)}
          </select>
        </label>
      </div>

      {feedback.message && <p className={`rounded-control px-4 py-3 text-sm ${feedback.error ? 'bg-danger-soft text-danger-dark' : 'bg-success-soft text-success-dark'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
      {isLoading && <p className="text-sm text-text-muted" role="status">{t('restaurantReservations.loading')}</p>}
      {isError && <div className="text-sm text-danger-dark"><p>{t('restaurantReservations.loadError')}</p><button type="button" onClick={refetch} className="font-semibold underline">{t('restaurantReservations.retry')}</button></div>}
      {!isLoading && !isError && !reservations.length && <p className="rounded-control bg-surface-muted p-4 text-sm text-text-muted">{t('restaurantReservations.empty')}</p>}

      {reservations.map((reservation) => (
        <article key={reservation._id} className="grid gap-4 rounded-control border border-border p-4 md:grid-cols-[1fr_auto]">
          <div>
            <div className="flex flex-wrap items-center gap-3"><strong className="text-brand">{reservation.reservationNumber}</strong><span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{t(`restaurantReservations.${reservation.status.toLowerCase()}`)}</span></div>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div><dt className="font-semibold text-text">{t('restaurantReservations.guest')}</dt><dd>{reservation.guestName}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.contact')}</dt><dd>{reservation.guestPhone} · {reservation.guestEmail}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.date')}</dt><dd>{reservation.reservationDate}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.time')}</dt><dd>{reservation.reservationTime}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.partySize')}</dt><dd>{reservation.partySize}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.table')}</dt><dd>{reservation.table?.tableNumber || '—'}</dd></div>
              <div><dt className="font-semibold text-text">{t('restaurantReservations.seating')}</dt><dd>{reservation.seatingPreference || '—'}</dd></div>
            </dl>
            {reservation.notes && <p className="mt-3 text-sm text-text-muted"><span className="font-semibold text-text">{t('restaurantReservations.notes')}:</span> {reservation.notes}</p>}
            {reservation.rejectionReason && <p className="mt-2 text-sm text-danger-dark"><span className="font-semibold">{t('restaurantReservations.rejectionReason')}:</span> {reservation.rejectionReason}</p>}
          </div>
          {reservation.status === 'PENDING' && <div className="flex items-start gap-2 md:pt-1"><button type="button" disabled={updateState.isLoading} onClick={() => updateReservation(reservation, 'CONFIRMED')} className="rounded-control bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{t('restaurantReservations.confirm')}</button><button type="button" disabled={updateState.isLoading} onClick={() => { setRejectionTarget(reservation); setRejectionReason(''); }} className="rounded-control border border-danger/30 px-3 py-2 text-xs font-semibold text-danger disabled:opacity-60">{t('restaurantReservations.reject')}</button></div>}
        </article>
      ))}

      {rejectionTarget && <form onSubmit={submitRejection} className="rounded-control border border-danger/25 bg-danger-soft p-4"><label className="block text-sm font-semibold text-text">{t('restaurantReservations.rejectionReason')}<textarea value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} placeholder={t('restaurantReservations.rejectionPlaceholder')} minLength={3} maxLength={500} required rows={3} className="mt-1 w-full rounded-control border border-border bg-white px-3 py-2 font-normal" /></label><div className="mt-3 flex gap-2"><button type="submit" disabled={updateState.isLoading} className="rounded-control bg-danger px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{t('restaurantReservations.submitRejection')}</button><button type="button" disabled={updateState.isLoading} onClick={() => setRejectionTarget(null)} className="rounded-control border border-border px-3 py-2 text-xs font-semibold text-text-secondary">{t('restaurantReservations.cancel')}</button></div></form>}
    </section>
  );
}

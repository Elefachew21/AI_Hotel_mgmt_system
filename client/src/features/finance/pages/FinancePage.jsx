import { useRef, useState } from 'react';
import { CircleDollarSign, Eye, RefreshCw, X } from 'lucide-react';
import { useSelector } from 'react-redux';
import Dialog from '../../../components/ui/Dialog';
import FeedbackToast from '../../../components/ui/FeedbackToast';
import { useTranslation } from '../../../i18n';
import { selectHasPermission } from '../../auth/authSelectors';
import { useListReservationsQuery } from '../../reservations/reservationApi';
import {
  useCloseFolioMutation,
  useGetFolioByReservationQuery,
  useInitializeChapaPaymentMutation,
  useRecordPaymentMutation,
} from '../financeApi';

const methods = ['CASH', 'CARD', 'TELEBIRR', 'CHAPA', 'BANK_TRANSFER', 'OTHER'];
const errorText = (error, fallback) =>
  error?.data?.message || error?.data?.error?.message || fallback;
const newKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function FolioDetails({ reservationId, canPay, canClose, t, onClose }) {
  const { data, isLoading, isError, refetch } =
    useGetFolioByReservationQuery(reservationId);
  const [recordPayment, { isLoading: paymentLoading }] =
    useRecordPaymentMutation();
  const [initializeChapaPayment, { isLoading: chapaLoading }] =
    useInitializeChapaPaymentMutation();
  const [closeFolio, { isLoading: closeLoading }] = useCloseFolioMutation();
  const [form, setForm] = useState({
    amount: '',
    method: 'CASH',
    transactionReference: '',
    notes: '',
  });
  const [feedback, setFeedback] = useState({ message: '', tone: 'info' });
  const paymentKey = useRef(null);
  const folio = data?.data?.folio;
  const totals = data?.data?.totals;
  const saving = paymentLoading || chapaLoading || closeLoading;
  const money = (value) =>
    value == null ? t('finance.unavailable') : Number(value).toFixed(2);
  const update = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const submitPayment = async (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0)
      return setFeedback({
        message: t('finance.paymentValidation'),
        tone: 'error',
      });
    const body = {
      folioId: folio._id,
      amount,
      method: form.method,
      transactionReference: form.transactionReference.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
    if (!paymentKey.current) paymentKey.current = newKey();
    if (form.method === 'CHAPA') {
      try {
        const result = await initializeChapaPayment({
          body: { folioId: folio._id, amount },
          idempotencyKey: paymentKey.current,
        }).unwrap();
        const checkoutUrl = result?.data?.paymentAttempt?.checkoutUrl;
        if (!checkoutUrl) throw new Error('Missing checkout URL');
        window.location.assign(checkoutUrl);
      } catch (error) {
        setFeedback({
          message: errorText(error, t('finance.chapaStartError')),
          tone: 'error',
        });
      }
      return;
    }
    try {
      await recordPayment({
        body,
        idempotencyKey: paymentKey.current,
      }).unwrap();
      paymentKey.current = null;
      setForm({
        amount: '',
        method: 'CASH',
        transactionReference: '',
        notes: '',
      });
      setFeedback({ message: t('finance.paymentSuccess'), tone: 'success' });
      refetch();
    } catch (error) {
      setFeedback({
        message: errorText(error, t('finance.paymentError')),
        tone: 'error',
      });
    }
  };
  const submitClose = async () => {
    if (!window.confirm(t('finance.closeConfirm'))) return;
    try {
      await closeFolio({ id: folio._id, idempotencyKey: newKey() }).unwrap();
      setFeedback({ message: t('finance.closeSuccess'), tone: 'success' });
      refetch();
    } catch (error) {
      setFeedback({
        message: errorText(error, t('finance.closeError')),
        tone: 'error',
      });
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="folio-details-title"
      className="max-w-3xl p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="folio-details-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('finance.folioDetails')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {folio?.reservation?.reservationNumber || reservationId}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('finance.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={18} />
        </button>
      </div>
      {isLoading ? (
        <p className="mt-6 text-sm text-text-muted" role="status">
          {t('finance.loadingDetails')}
        </p>
      ) : isError || !folio ? (
        <div className="mt-6">
          <p className="text-sm text-danger" role="alert">
            {t('finance.folioError')}
          </p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            {t('finance.retry')}
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-6 grid gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('finance.status')}
              </dt>
              <dd className="mt-1 font-semibold text-text">{folio.status}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('finance.charges')}
              </dt>
              <dd className="mt-1 text-text">{money(totals?.totalCharges)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('finance.paid')}
              </dt>
              <dd className="mt-1 text-text">{money(totals?.totalPaid)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('finance.balance')}
              </dt>
              <dd className="mt-1 font-semibold text-brand">
                {money(totals?.balanceDue)}
              </dd>
            </div>
          </dl>
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-3 py-3">{t('finance.charge')}</th>
                  <th className="px-3 py-3">{t('finance.amount')}</th>
                  <th className="px-3 py-3">{t('finance.date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(data.data.items || []).map((item) => (
                  <tr key={item._id}>
                    <td className="px-3 py-3">{item.description}</td>
                    <td className="px-3 py-3">{money(item.total)}</td>
                    <td className="px-3 py-3">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
                {(data.data.items || []).length === 0 && (
                  <tr>
                    <td colSpan="3" className="px-3 py-4 text-text-muted">
                      {t('finance.noCharges')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-3 py-3">{t('finance.payment')}</th>
                  <th className="px-3 py-3">{t('finance.amount')}</th>
                  <th className="px-3 py-3">{t('finance.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(data.data.payments || []).map((payment) => (
                  <tr key={payment._id}>
                    <td className="px-3 py-3">
                      {payment.method}
                      <span className="block text-xs text-text-muted">
                        {payment.providerReference ||
                          payment.transactionReference ||
                          t('finance.noReference')}
                      </span>
                    </td>
                    <td className="px-3 py-3">{money(payment.amount)}</td>
                    <td className="px-3 py-3">{payment.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canPay && folio.status === 'OPEN' && (
            <form
              onSubmit={submitPayment}
              className="mt-6 rounded-card border border-border bg-app-bg p-4"
            >
              <h3 className="font-heading text-lg font-semibold text-text">
                {form.method === 'CHAPA'
                  ? t('finance.payWithChapa')
                  : t('finance.recordPayment')}
              </h3>
              {form.method === 'CHAPA' && (
                <p className="mt-2 text-sm text-text-secondary">
                  {t('finance.chapaReferencePending')}
                </p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label>
                  <span className="mb-1 block text-sm font-semibold text-text">
                    {t('finance.amount')}
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => update('amount', e.target.value)}
                    disabled={saving}
                    className="w-full rounded-control border border-border px-3 py-2.5"
                  />
                </label>
                <label>
                  <span className="mb-1 block text-sm font-semibold text-text">
                    {t('finance.method')}
                  </span>
                  <select
                    value={form.method}
                    onChange={(e) => update('method', e.target.value)}
                    disabled={saving}
                    className="w-full rounded-control border border-border bg-white px-3 py-2.5"
                  >
                    {methods.map((method) => (
                      <option key={method} value={method}>
                        {t(`finance.methods.${method}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {form.method !== 'CHAPA' && (
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('finance.reference')}
                    </span>
                    <input
                      value={form.transactionReference}
                      onChange={(e) =>
                        update('transactionReference', e.target.value)
                      }
                      placeholder={
                        form.method === 'CASH'
                          ? 'Optional for cash payments'
                          : 'Provider receipt or transaction reference'
                      }
                      title={
                        form.method === 'CASH'
                          ? 'Optional for cash payments.'
                          : 'Enter the provider receipt or transaction reference when available.'
                      }
                      disabled={saving}
                      className="w-full rounded-control border border-border px-3 py-2.5"
                    />
                  </label>
                )}
                <label>
                  <span className="mb-1 block text-sm font-semibold text-text">
                    {t('finance.notes')}
                  </span>
                  <input
                    value={form.notes}
                    onChange={(e) => update('notes', e.target.value)}
                    disabled={saving}
                    className="w-full rounded-control border border-border px-3 py-2.5"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="mt-4 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {chapaLoading
                  ? t('finance.chapaStarting')
                  : paymentLoading
                    ? t('finance.saving')
                    : form.method === 'CHAPA'
                      ? t('finance.payWithChapa')
                      : t('finance.recordPayment')}
              </button>
            </form>
          )}
          {canClose && folio.status === 'OPEN' && (
            <button
              type="button"
              onClick={submitClose}
              disabled={saving || Number(totals?.balanceDue || 0) > 0}
              className="mt-4 rounded-control border border-danger/30 px-4 py-2.5 text-sm font-semibold text-danger disabled:cursor-not-allowed disabled:opacity-50"
            >
              {closeLoading ? t('finance.saving') : t('finance.closeFolio')}
            </button>
          )}
          {feedback.message && (
            <FeedbackToast
              message={feedback.message}
              tone={feedback.tone}
              onDismiss={() => setFeedback({ message: '', tone: 'info' })}
            />
          )}
        </>
      )}
    </Dialog>
  );
}

export default function FinancePage() {
  const { t } = useTranslation();
  const canPay = useSelector(selectHasPermission('payments:create'));
  const canClose = useSelector(selectHasPermission('folios:close'));
  const canReadReservations = useSelector(
    selectHasPermission('reservations:read'),
  );
  const [reservationId, setReservationId] = useState('');
  const [selectedReservation, setSelectedReservation] = useState(null);
  const { data, isLoading, isError, isFetching, refetch } =
    useListReservationsQuery(
      { page: 1, limit: 100 },
      { skip: !canReadReservations },
    );
  const reservations = data?.data?.reservations || [];
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
            {t('staff.workspace')}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-brand">
            {t('finance.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            {t('finance.description')}
          </p>
        </div>
        <button
          type="button"
          onClick={refetch}
          disabled={!canReadReservations || isFetching}
          className="inline-flex items-center gap-2 rounded-control border border-border bg-white px-3 py-2 text-sm font-semibold text-brand"
        >
          <RefreshCw size={16} />
          {t('finance.refresh')}
        </button>
      </section>
      <section className="rounded-card border border-border bg-white p-5 shadow-card">
        <h2 className="font-heading text-xl font-semibold text-text">
          {t('finance.folioLookup')}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          {t('finance.folioLookupDescription')}
        </p>
        {!canReadReservations ? (
          <p className="mt-4 rounded-control border border-warning/30 bg-warning-soft p-3 text-sm text-warning-dark">
            {t('finance.reservationLookupUnavailable')}
          </p>
        ) : isLoading ? (
          <p className="mt-4 text-sm text-text-muted" role="status">
            {t('finance.loadingReservations')}
          </p>
        ) : isError ? (
          <div className="mt-4">
            <p className="text-sm text-danger" role="alert">
              {t('finance.reservationError')}
            </p>
            <button
              type="button"
              onClick={refetch}
              className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
            >
              {t('finance.retry')}
            </button>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <select
              value={reservationId}
              onChange={(e) => setReservationId(e.target.value)}
              className="min-w-0 flex-1 rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">{t('finance.selectReservation')}</option>
              {reservations.map((reservation) => (
                <option key={reservation._id} value={reservation._id}>
                  {reservation.reservationNumber || reservation._id} —{' '}
                  {reservation.customer
                    ? `${reservation.customer.firstName} ${reservation.customer.lastName}`
                    : t('finance.unavailable')}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!reservationId}
              onClick={() => setSelectedReservation(reservationId)}
              className="inline-flex items-center justify-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Eye size={17} />
              {t('finance.viewFolio')}
            </button>
          </div>
        )}
      </section>
      {canReadReservations &&
        !isLoading &&
        !isError &&
        reservations.length === 0 && (
          <section className="rounded-card border border-border bg-white p-10 text-center shadow-card">
            <CircleDollarSign className="mx-auto text-brand" size={28} />
            <h2 className="mt-3 font-heading text-lg font-semibold text-text">
              {t('finance.noReservations')}
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              {t('finance.noReservationsText')}
            </p>
          </section>
        )}
      {selectedReservation && (
        <FolioDetails
          reservationId={selectedReservation}
          canPay={canPay}
          canClose={canClose}
          t={t}
          onClose={() => setSelectedReservation(null)}
        />
      )}
    </div>
  );
}

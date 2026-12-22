import { useState } from 'react';
import {
  useListPendingAlternativePaymentsQuery,
  useVerifyAlternativePaymentMutation,
} from '../financeApi';
const key = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const displayReference = (payment) =>
  payment.transactionReference?.startsWith('CASH-')
    ? 'Cash collection'
    : payment.transactionReference || 'Cash collection';
export default function PaymentVerificationPage() {
  const { data, isLoading, isError, refetch } =
    useListPendingAlternativePaymentsQuery();
  const [verify, state] = useVerifyAlternativePaymentMutation();
  const [reason, setReason] = useState({});
  const payments = data?.data?.payments || [];
  const decide = async (payment, decision) => {
    if (decision === 'REJECT' && !reason[payment._id]?.trim()) return;
    await verify({
      id: payment._id,
      decision,
      rejectionReason: reason[payment._id],
      idempotencyKey: key(),
    }).unwrap();
  };
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
          Finance
        </p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-brand">
          Alternative payment verification
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Confirm cash received or review CBE transfer claims. Pending claims do
          not increase paid balances.
        </p>
      </header>
      {isLoading && <p role="status">Loading pending payments…</p>}
      {isError && (
        <div className="rounded-card bg-danger-soft p-5 text-danger">
          Payments could not be loaded.{' '}
          <button type="button" onClick={refetch} className="underline">
            Try again
          </button>
        </div>
      )}
      <div className="space-y-4">
        {!isLoading && !payments.length && (
          <p className="rounded-card border border-border bg-white p-8 text-center text-text-muted">
            No pending alternative payments.
          </p>
        )}
        {payments.map((payment) => (
          <article
            key={payment._id}
            className="rounded-card border border-border bg-white p-5 shadow-card"
          >
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-text-muted">
                  {payment.method}
                </p>
                <h2 className="mt-1 font-heading text-xl font-bold text-brand">
                  {Number(payment.amount).toLocaleString()} ETB
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  {displayReference(payment)} ·{' '}
                  {new Date(payment.createdAt).toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  {payment.folio?.reservation ||
                    payment.restaurantBill?._id ||
                    'Payment record'}
                </p>
              </div>
              <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning-dark">
                PENDING VERIFICATION
              </span>
            </div>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                value={reason[payment._id] || ''}
                onChange={(event) =>
                  setReason((current) => ({
                    ...current,
                    [payment._id]: event.target.value,
                  }))
                }
                placeholder="Rejection reason (required to reject)"
                className="min-w-0 flex-1 rounded-control border border-border px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={state.isLoading}
                onClick={() => decide(payment, 'REJECT')}
                className="rounded-control border border-danger/40 px-4 py-2.5 text-sm font-semibold text-danger disabled:opacity-50"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={state.isLoading}
                onClick={() => decide(payment, 'APPROVE')}
                className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Confirm received
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

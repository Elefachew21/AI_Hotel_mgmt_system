import { useMemo, useState } from 'react';
import { FileText, Receipt, Send, Wallet } from 'lucide-react';
import { useSelector } from 'react-redux';
import { selectHasPermission } from '../../auth/authSelectors';
import {
  useCreateGroupInvoiceMutation,
  useGetGroupBillingSummaryQuery,
  useListGroupTransfersQuery,
  useTransferGroupChargeMutation,
} from '../reservationApi';
import {
  useInitializeChapaPaymentMutation,
  useRecordPaymentMutation,
} from '../../finance/financeApi';

const key = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const money = (value) =>
  `${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

export default function GroupBillingPanel({ groupId }) {
  const { data, isLoading, isError, refetch } =
    useGetGroupBillingSummaryQuery(groupId);
  const { data: transferData, refetch: refetchTransfers } =
    useListGroupTransfersQuery(groupId);
  const [transfer] = useTransferGroupChargeMutation();
  const [recordPayment, paymentState] = useRecordPaymentMutation();
  const [initialize, chapaState] = useInitializeChapaPaymentMutation();
  const [createInvoice, invoiceState] = useCreateGroupInvoiceMutation();
  const [selectedCharge, setSelectedCharge] = useState('');
  const [reason, setReason] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [message, setMessage] = useState('');
  const [payment, setPayment] = useState({
    amount: '',
    method: 'CASH',
    transactionReference: '',
    notes: '',
  });
  const canTransfer = useSelector(
    selectHasPermission('group-reservations:transfer-charges'),
  );
  const canInvoice = useSelector(
    selectHasPermission('group-reservations:invoice'),
  );
  const canPay = useSelector(selectHasPermission('payments:create'));
  const summary = data?.data;
  const master = summary?.masterFolio;
  const balance = Number(master?.totals?.balanceDue || 0);
  const charges = useMemo(
    () =>
      (summary?.reservations || []).flatMap((entry) =>
        (entry.individualCharges || []).map((charge) => ({
          ...charge,
          reservationNumber: entry.reservationNumber,
        })),
      ),
    [summary],
  );
  const refresh = () => {
    refetch();
    refetchTransfers();
  };
  const transferCharge = async () => {
    if (!selectedCharge) return;
    try {
      await transfer({
        groupId,
        folioItemId: selectedCharge,
        reason,
        idempotencyKey: key(),
      }).unwrap();
      setSelectedCharge('');
      setReason('');
      refresh();
      setMessage('Charge transferred to the master folio.');
    } catch (error) {
      setMessage(
        error?.data?.message || 'The charge could not be transferred.',
      );
    }
  };
  const savePayment = async (event) => {
    event.preventDefault();
    try {
      await recordPayment({
        body: {
          folioId: master._id,
          amount: Number(payment.amount),
          method: payment.method,
          transactionReference: payment.transactionReference || undefined,
          notes: payment.notes || undefined,
        },
        idempotencyKey: key(),
      }).unwrap();
      setPayment({
        amount: '',
        method: 'CASH',
        transactionReference: '',
        notes: '',
      });
      refresh();
      setMessage('Payment recorded successfully.');
    } catch (error) {
      setMessage(error?.data?.message || 'Payment could not be recorded.');
    }
  };
  const startChapa = async () => {
    try {
      const result = await initialize({
        body: { folioId: master._id, amount: balance },
        idempotencyKey: key(),
      }).unwrap();
      const url = result?.data?.paymentAttempt?.checkoutUrl;
      if (!url) throw new Error('Missing checkout URL');
      window.location.assign(url);
    } catch (error) {
      setMessage(
        error?.data?.message ||
          'Online checkout could not be started. No payment was recorded.',
      );
    }
  };
  const issueInvoice = async () => {
    try {
      const result = await createInvoice({
        groupId,
        idempotencyKey: key(),
      }).unwrap();
      setInvoice(result?.data?.invoice || null);
      setMessage('Invoice snapshot is ready.');
    } catch (error) {
      setMessage(error?.data?.message || 'The invoice could not be generated.');
    }
  };
  if (isLoading)
    return (
      <section className="rounded-card border border-border bg-white p-5 shadow-card">
        <p className="text-sm text-text-muted" role="status">
          Loading master billing…
        </p>
      </section>
    );
  if (isError || !summary)
    return (
      <section className="rounded-card border border-danger/25 bg-danger-soft p-5">
        <p className="text-sm text-danger" role="alert">
          Master billing could not be loaded.
        </p>
        <button
          type="button"
          onClick={refetch}
          className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
        >
          Try again
        </button>
      </section>
    );
  return (
    <section className="space-y-4 rounded-card border border-border bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-champagne-dark">
            Master billing
          </p>
          <h2 className="mt-1 font-heading text-xl font-bold text-brand">
            {summary.group?.groupNumber || groupId}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Master folio {master?._id || 'not created'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canInvoice && master && (
            <button
              type="button"
              onClick={issueInvoice}
              disabled={invoiceState.isLoading}
              className="inline-flex items-center gap-2 rounded-control border border-brand/30 px-3 py-2 text-sm font-semibold text-brand"
            >
              <FileText size={16} />
              {invoiceState.isLoading ? 'Preparing…' : 'Generate invoice'}
            </button>
          )}
          {canPay && master && balance > 0 && (
            <button
              type="button"
              onClick={startChapa}
              disabled={chapaState.isLoading}
              className="inline-flex items-center gap-2 rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white"
            >
              <Send size={16} />
              {chapaState.isLoading ? 'Opening checkout…' : 'Pay With Chapa'}
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-control bg-app-bg p-4">
          <p className="text-xs uppercase text-text-muted">Charges</p>
          <p className="mt-1 text-lg font-bold text-brand">
            {money(master?.totals?.totalCharges)}
          </p>
        </div>
        <div className="rounded-control bg-app-bg p-4">
          <p className="text-xs uppercase text-text-muted">Paid</p>
          <p className="mt-1 text-lg font-bold text-brand">
            {money(master?.totals?.totalPaid)}
          </p>
        </div>
        <div className="rounded-control bg-app-bg p-4">
          <p className="text-xs uppercase text-text-muted">Outstanding</p>
          <p className="mt-1 text-lg font-bold text-brand">{money(balance)}</p>
        </div>
      </div>
      {message && (
        <p
          className="rounded-control bg-success-soft px-3 py-2 text-sm text-success-dark"
          role="status"
        >
          {message}
        </p>
      )}
      {master && canTransfer && charges.length > 0 && (
        <div className="border-t border-border pt-4">
          <h3 className="font-semibold text-brand">
            Transfer eligible member charges
          </h3>
          <div className="mt-3 grid gap-3 md:grid-cols-[1fr_auto]">
            <select
              value={selectedCharge}
              onChange={(event) => setSelectedCharge(event.target.value)}
              className="rounded-control border border-border px-3 py-2 text-sm"
            >
              <option value="">Select a charge</option>
              {charges.map((charge) => (
                <option key={charge._id} value={charge._id}>
                  {charge.reservationNumber} · {charge.description} ·{' '}
                  {money(charge.total)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={transferCharge}
              disabled={!selectedCharge}
              className="rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Transfer
            </button>
          </div>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Reason (optional)"
            className="mt-3 w-full rounded-control border border-border px-3 py-2 text-sm"
          />
        </div>
      )}
      {master && canPay && balance > 0 && (
        <form onSubmit={savePayment} className="border-t border-border pt-4">
          <h3 className="font-semibold text-brand">Record manual payment</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              required
              min="0.01"
              max={balance}
              step="0.01"
              type="number"
              value={payment.amount}
              onChange={(event) =>
                setPayment({ ...payment, amount: event.target.value })
              }
              placeholder={`Amount up to ${money(balance)}`}
              className="rounded-control border border-border px-3 py-2 text-sm"
            />
            <select
              value={payment.method}
              onChange={(event) =>
                setPayment({ ...payment, method: event.target.value })
              }
              className="rounded-control border border-border px-3 py-2 text-sm"
            >
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
              <option value="TELEBIRR">Telebirr</option>
              <option value="BANK_TRANSFER">Bank transfer</option>
              <option value="OTHER">Other</option>
            </select>
            <input
              value={payment.transactionReference}
              onChange={(event) =>
                setPayment({
                  ...payment,
                  transactionReference: event.target.value,
                })
              }
              placeholder="Reference (if applicable)"
              className="rounded-control border border-border px-3 py-2 text-sm"
            />
            <input
              value={payment.notes}
              onChange={(event) =>
                setPayment({ ...payment, notes: event.target.value })
              }
              placeholder="Notes"
              className="rounded-control border border-border px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={paymentState.isLoading}
            className="mt-3 inline-flex items-center gap-2 rounded-control border border-brand/30 px-4 py-2 text-sm font-semibold text-brand"
          >
            <Wallet size={16} />
            {paymentState.isLoading ? 'Saving…' : 'Record payment'}
          </button>
        </form>
      )}
      {invoice?.snapshot && (
        <div className="border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold text-brand">
              Invoice {invoice.invoiceNumber}
            </h3>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-control border border-border px-3 py-2 text-sm font-semibold text-brand"
            >
              <Receipt size={16} />
              Print
            </button>
          </div>
          <p className="mt-2 text-sm text-text-secondary">
            Issued{' '}
            {new Date(
              invoice.snapshot.issuedAt || invoice.createdAt,
            ).toLocaleString()}{' '}
            · Total {money(invoice.snapshot.totals?.totalCharges)} · Balance{' '}
            {money(invoice.snapshot.totals?.balanceDue)}
          </p>
        </div>
      )}
      {transferData?.data?.transfers?.length > 0 && (
        <div className="border-t border-border pt-4">
          <h3 className="font-semibold text-brand">Transfer history</h3>
          <div className="mt-2 space-y-2 text-sm">
            {transferData.data.transfers.map((item) => (
              <div
                key={item._id}
                className="flex flex-wrap justify-between gap-2 rounded-control bg-app-bg px-3 py-2"
              >
                <span>
                  {item.transferReference} · {money(item.amount)}
                </span>
                <span className="text-text-muted">
                  {item.reason || 'No reason provided'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader';
import { useTranslation } from '../../../i18n';
import {
  useGetPublicBillQuery,
  useInitializeRestaurantChapaMutation,
  useRequestPublicBillMutation,
  useSubmitRestaurantAlternativePaymentMutation,
} from '../../restaurant/restaurantWorkflowApi';
import { useGetPublicPaymentOptionsQuery } from '../../pricing/pricingApi';
import { formatMoney } from '../../pricing/pricingUtils.js';

const key = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;

export default function PublicRestaurantCheckoutPage() {
  const { token } = useParams();
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useGetPublicBillQuery(token, {
    pollingInterval: 10000,
    skip: !token,
  });
  const { data: optionsData } = useGetPublicPaymentOptionsQuery();
  const options = optionsData?.data || {};
  const [requestBill, requestState] = useRequestPublicBillMutation();
  const [initialize, paymentState] = useInitializeRestaurantChapaMutation();
  const [submitAlternative, alternativeState] =
    useSubmitRestaurantAlternativePaymentMutation();
  const [method, setMethod] = useState('CHAPA');
  const [reference, setReference] = useState('');
  const [message, setMessage] = useState('');
  const bill = data?.data?.bill;
  const request = async () => {
    setMessage('');
    try {
      await requestBill(token).unwrap();
      await refetch();
    } catch {
      setMessage(t('publicRestaurant.finalBillError'));
    }
  };
  const pay = async () => {
    setMessage('');
    try {
      if (method === 'CHAPA') {
        const result = await initialize({
          billToken: token,
          idempotencyKey: key(),
        }).unwrap();
        const url = result?.data?.paymentAttempt?.checkoutUrl;
        if (!url || !/^https:\/\//i.test(url)) throw new Error();
        window.location.assign(url);
        return;
      }
      const result = await submitAlternative({
        billToken: token,
        body: {
          method,
          amount: Number(bill.outstandingAmount),
          transactionReference: reference.trim() || undefined,
        },
        idempotencyKey: key(),
      }).unwrap();
      if (result?.data?.payment?.status === 'PENDING')
        setMessage(t('publicRestaurant.paymentSubmitted'));
    } catch (error) {
      setMessage(error?.data?.message || t('publicRestaurant.paymentError'));
    }
  };
  const surface =
    'rounded-card border border-[#3b3429] bg-[#191816] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.2)] md:p-8';
  if (isLoading)
    return (
      <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
        <PublicHeader />
        <p className="mx-auto max-w-3xl p-6 text-[#a9a198]" role="status">
          {t('publicRestaurant.preparingBill')}
        </p>
      </main>
    );
  if (isError || !bill)
    return (
      <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
        <PublicHeader />
        <section className="mx-auto max-w-xl px-5 py-16 text-center">
          <div className={surface}>
            <h1 className="font-heading text-2xl font-bold text-[#f4eddf]">
              {t('publicRestaurant.billUnavailable')}
            </h1>
            <p className="mt-3 text-sm text-[#a9a198]">
              {t('publicRestaurant.billLoadError')}
            </p>
            <button
              type="button"
              onClick={refetch}
              className="mt-5 rounded-control bg-[#c9a45b] px-4 py-2.5 font-semibold text-[#171513]"
            >
              {t('publicRestaurant.showRetry')}
            </button>
          </div>
        </section>
      </main>
    );
  const items =
    bill.orders?.flatMap((order) =>
      (order.items || []).map((item) => ({
        ...item,
        orderNumber: order.orderNumber,
      })),
    ) || [];
  const methods = [
    'CHAPA',
    options.cbeTransferEnabled && 'CBE_TRANSFER',
    options.cashEnabled && 'CASH',
  ].filter(Boolean);
  return (
    <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
      <PublicHeader />
      <section className="mx-auto max-w-6xl px-5 py-10 md:py-14">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d4af67]">
              {t('publicRestaurant.restaurantName')}
            </p>
            <h1 className="mt-2 font-heading text-4xl font-bold text-[#b78d37]">
              {t('publicRestaurant.checkout')}
            </h1>
            <p className="mt-2 text-[#a9a198]">
              {t('publicRestaurant.reviewBill')}
            </p>
          </div>
          <Link
            to={`/restaurant/orders/${bill.orders?.[0]?.trackingToken || ''}`}
            className="text-sm font-semibold text-[#d4af67] hover:text-[#f0c978]"
          >
            {t('publicRestaurant.backTracking')}
          </Link>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className={surface}>
            <h2 className="font-heading text-xl font-bold text-[#f4eddf]">
              {t('publicRestaurant.orderSummary')}
            </h2>
            <div className="mt-4 space-y-4">
              {items.map((item) => (
                <div
                  key={item._id}
                  className="flex justify-between gap-4 border-b border-[#3b3429] pb-4"
                >
                  <p className="font-semibold text-[#f4eddf]">
                    {item.quantity}× {item.name}
                    <span className="mt-1 block text-xs text-[#8f887e]">
                      {item.orderNumber}
                    </span>
                  </p>
                  <p className="font-semibold text-[#d4af67]">
                    {formatMoney(item.total, bill.currency)}
                  </p>
                </div>
              ))}
            </div>
          </section>
          <aside className={surface}>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#d4af67]">
              {t('publicRestaurant.securePayment')}
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold text-[#f4eddf]">
              {t('publicRestaurant.payRestaurantBill')}
            </h2>
            <dl className="mt-7 space-y-3 border-y border-[#3b3429] py-5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#8f887e]">
                  {t('publicRestaurant.displayedSubtotal')}
                </dt>
                <dd className="font-semibold">
                  {formatMoney(bill.subtotal, bill.currency)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#8f887e]">
                  {t('publicRestaurant.serviceCharge')}
                </dt>
                <dd className="font-semibold">
                  {formatMoney(bill.serviceChargeAmount, bill.currency)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#8f887e]">{t('publicRestaurant.tax')}</dt>
                <dd className="font-semibold">
                  {formatMoney(bill.taxAmount, bill.currency)}
                </dd>
              </div>
              <div className="flex justify-between pt-2 text-base">
                <dt className="font-bold text-[#f4eddf]">
                  {t('publicRestaurant.amountDue')}
                </dt>
                <dd className="font-bold text-[#d4af67]">
                  {formatMoney(bill.outstandingAmount, bill.currency)}
                </dd>
              </div>
            </dl>
            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              {methods.map((value) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => setMethod(value)}
                  className={`rounded-control border p-2.5 text-xs font-semibold ${method === value ? 'border-[#c9a45b] bg-[#2a241b] text-[#d4af67]' : 'border-[#443b31] text-[#aaa095]'}`}
                >
                  {value === 'CBE_TRANSFER' ? 'CBE Transfer' : value}
                </button>
              ))}
            </div>
            {method === 'CBE_TRANSFER' && options.cbe && (
              <div className="mt-4 rounded-control border border-[#443b31] bg-[#11100f] p-4 text-sm text-[#d9d0c2]">
                <p className="font-semibold text-[#f4eddf]">
                  {options.cbe.bankName}
                </p>
                <p>
                  {t('publicRestaurant.accountHolder')}:{' '}
                  {options.cbe.accountHolder || 'Configured account'}
                </p>
                <p>
                  {t('publicRestaurant.accountNumber')}:{' '}
                  {options.cbe.accountNumber}
                </p>
                {options.cbe.branch && (
                  <p>
                    {t('publicRestaurant.branch')}: {options.cbe.branch}
                  </p>
                )}
                <p className="mt-2 text-[#a9a198]">
                  {options.cbe.instructions}
                </p>
                <input
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder={t('publicRestaurant.cbeReference')}
                  className="mt-3 w-full rounded-control border border-[#443b31] bg-[#191816] px-3 py-2.5 text-[#f4eddf] placeholder:text-[#81796e]"
                />
              </div>
            )}
            {method === 'CASH' && (
              <div className="mt-4 rounded-control border border-[#443b31] bg-[#11100f] p-4 text-sm text-[#d9d0c2]">
                <p>{options.cashInstructions}</p>
                <p className="mt-2 font-semibold">
                  {t('publicRestaurant.collectionPoint')}:{' '}
                  {options.cashCollectionPoint}
                </p>
              </div>
            )}
            {message && (
              <p className="mt-5 rounded-control border border-[#6c5731] bg-[#2a241b] p-3 text-sm text-[#e7c980]">
                {message}
              </p>
            )}
            {bill.status === 'OPEN' && (
              <button
                type="button"
                onClick={request}
                disabled={requestState.isLoading}
                className="mt-5 w-full rounded-control border border-[#c9a45b] px-4 py-3 text-sm font-bold text-[#d4af67] disabled:opacity-60"
              >
                {requestState.isLoading
                  ? t('publicRestaurant.preparingBill')
                  : t('publicRestaurant.viewBillPay')}
              </button>
            )}
            {bill.outstandingAmount > 0 && bill.status !== 'OPEN' && (
              <button
                type="button"
                onClick={pay}
                disabled={paymentState.isLoading || alternativeState.isLoading}
                className="mt-3 w-full rounded-control bg-[#c9a45b] px-4 py-3 text-sm font-bold text-[#171513] disabled:opacity-60"
              >
                {method === 'CHAPA'
                  ? paymentState.isLoading
                    ? t('publicRestaurant.openingChapa')
                    : t('publicRestaurant.continueChapa')
                  : alternativeState.isLoading
                    ? t('publicRestaurant.submittingPayment')
                    : t('publicRestaurant.submitVerification')}
              </button>
            )}
            {bill.status === 'PAID' && (
              <p className="mt-5 text-center font-semibold text-[#d4af67]">
                {t('publicRestaurant.paidInFull')}
              </p>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}

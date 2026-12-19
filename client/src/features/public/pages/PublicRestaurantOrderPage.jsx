import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader';
import RestaurantReviewForm from '../components/RestaurantReviewForm';
import { useTranslation } from '../../../i18n';
import {
  useGetPublicOrderQuery,
  useRequestPublicBillMutation,
} from '../../restaurant/restaurantWorkflowApi';

const statusKey = {
  PENDING: 'orderReceived',
  PREPARING: 'kitchenPreparing',
  COOKING: 'kitchenPreparing',
  READY: 'foodReady',
  COMPLETED: 'served',
  CANCELLED: 'cancelled',
};

export default function PublicRestaurantOrderPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useGetPublicOrderQuery(token, {
    pollingInterval: 15000,
    skip: !token,
  });
  const [requestBill, requestState] = useRequestPublicBillMutation();
  const [message, setMessage] = useState('');
  const order = data?.data?.order;
  const bill = order?.bill;
  const openCheckout = () =>
    bill?.billToken && navigate(`/restaurant/checkout/${bill.billToken}`);
  const viewBillAndPay = async () => {
    if (!bill?.billToken) return;
    if (bill.status !== 'OPEN') return openCheckout();
    setMessage('');
    try {
      const result = await requestBill(bill.billToken).unwrap();
      if (result?.data?.bill?.billToken)
        navigate(`/restaurant/checkout/${result.data.bill.billToken}`);
    } catch {
      setMessage(t('publicRestaurant.finalBillError'));
    }
  };
  const surface =
    'rounded-card border border-[#3b3429] bg-[#191816] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.2)] md:p-7';
  if (isLoading)
    return (
      <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
        <PublicHeader />
        <p className="mx-auto max-w-2xl p-6 text-[#a9a198]" role="status">
          {t('publicRestaurant.loading')}
        </p>
      </main>
    );
  if (isError || !order)
    return (
      <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
        <PublicHeader />
        <section className="mx-auto max-w-2xl p-6">
          <p className={`${surface} text-center text-[#a9a198]`}>
            {t('publicRestaurant.orderUnavailable')}
          </p>
          <button
            type="button"
            onClick={refetch}
            className="mt-4 rounded-control bg-[#c9a45b] px-4 py-2 font-semibold text-[#171513]"
          >
            {t('publicRestaurant.showRetry')}
          </button>
        </section>
      </main>
    );
  const kitchenStatus = order.kitchen?.status;
  return (
    <main className="min-h-screen bg-[#11100f] text-[#f4eddf]">
      <PublicHeader />
      <section className="mx-auto max-w-3xl space-y-6 px-5 py-10 md:py-14">
        <Link
          to="/restaurant"
          className="inline-flex items-center justify-center rounded-lg
             border border-[#d4af67] bg-[#d4af67]
             px-5 py-2.5 text-base font-bold
             text-[#171717] shadow-sm
             transition-all duration-200
             hover:bg-[#f0c978]
             hover:border-[#f0c978]
             hover:shadow-md
             focus-visible:outline-none
             focus-visible:ring-2
             focus-visible:ring-[#d4af67]
             focus-visible:ring-offset-2"
        >
          ← {t('publicRestaurant.backToRestaurant')}
        </Link>
        <header>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d4af67]">
            {t('publicRestaurant.restaurantName')}
          </p>
          <h1 className="mt-2 font-heading text-3xl font-bold text-[#f2ad23a7]">
            {t('publicRestaurant.order')} {order.orderNumber}
          </h1>
          <p className="mt-2 text-[#a9a198]">
            {t('publicRestaurant.table', { number: order.table?.tableNumber })}{' '}
            ·{' '}
            {t(
              `publicRestaurant.${statusKey[order.status] || 'orderReceived'}`,
            )}
          </p>
        </header>
        <section className={surface}>
          <h2 className="font-heading text-xl font-bold text-[#f4eddf]">
            {t('publicRestaurant.kitchenStatus')}
          </h2>
          <p className="mt-3 text-sm text-[#a9a198]">
            {kitchenStatus === 'READY'
              ? t('publicRestaurant.readyForCollection')
              : kitchenStatus === 'SERVED'
                ? t('publicRestaurant.served')
                : ['PREPARING', 'COOKING'].includes(kitchenStatus)
                  ? t('publicRestaurant.kitchenPreparingMessage')
                  : t('publicRestaurant.waitingKitchen')}
          </p>
          {order.kitchen?.estimatedCompletionAt &&
          !['READY', 'SERVED'].includes(kitchenStatus) ? (
            <p className="mt-2 text-sm font-semibold text-[#d4af67]">
              {t('publicRestaurant.estimatedCompletion', {
                time: new Date(
                  order.kitchen.estimatedCompletionAt,
                ).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })}
            </p>
          ) : kitchenStatus && !['READY', 'SERVED'].includes(kitchenStatus) ? (
            <p className="mt-2 text-xs text-[#8f887e]">
              {t('publicRestaurant.estimateUnavailable')}
            </p>
          ) : null}
        </section>
        <section className={surface}>
          <h2 className="font-heading text-xl font-bold text-[#f4eddf]">
            {t('publicRestaurant.orderDetails')}
          </h2>
          <div className="mt-5 space-y-3">
            {(order.items || []).map((item) => (
              <div
                key={item._id}
                className="flex justify-between gap-4 border-b border-[#3b3429] pb-3 text-sm"
              >
                <span>
                  <strong className="text-[#d4af67]">{item.quantity}×</strong>{' '}
                  {item.name}
                  {item.notes && (
                    <small className="block text-[#8f887e]">{item.notes}</small>
                  )}
                </span>
                <span className="font-semibold text-[#f4eddf]">
                  {Number(item.total).toLocaleString()} ETB
                </span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-between font-bold">
            <span>{t('publicRestaurant.total')}</span>
            <span className="text-[#d4af67]">
              {Number(order.totalAmount).toLocaleString()} ETB
            </span>
          </div>
        </section>
        {bill && (
          <section className={surface}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-heading text-xl font-bold text-[#f4eddf]">
                {t('publicRestaurant.restaurantBill')}
              </h2>
              <span className="rounded-full border border-[#6c5731] bg-[#2a241b] px-3 py-1 text-xs font-bold text-[#d4af67]">
                {bill.status}
              </span>
            </div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-[#8f887e]">
                  {t('publicRestaurant.total')}
                </dt>
                <dd className="mt-1 font-bold">
                  {Number(bill.totalAmount).toLocaleString()} ETB
                </dd>
              </div>
              <div>
                <dt className="text-[#8f887e]">{t('publicRestaurant.paid')}</dt>
                <dd className="mt-1 font-bold">
                  {Number(bill.paidAmount).toLocaleString()} ETB
                </dd>
              </div>
              <div>
                <dt className="text-[#8f887e]">
                  {t('publicRestaurant.outstanding')}
                </dt>
                <dd className="mt-1 font-bold text-[#d4af67]">
                  {Number(bill.outstandingAmount).toLocaleString()} ETB
                </dd>
              </div>
            </dl>
            {message && (
              <p
                className="mt-5 rounded-control border border-[#734a43] bg-[#321f1d] p-3 text-sm text-[#f0b3a8]"
                role="alert"
              >
                {message}
              </p>
            )}
            <div className="mt-6">
              {bill.status === 'PAID' ? (
                <p className="font-semibold text-[#d4af67]">
                  {t('publicRestaurant.paidInFull')}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={viewBillAndPay}
                  disabled={requestState.isLoading}
                  className="rounded-control bg-[#c9a45b] px-5 py-3 text-sm font-bold text-[#171513] shadow-card transition hover:bg-[#dfbd79] disabled:cursor-wait disabled:opacity-60"
                >
                  {requestState.isLoading
                    ? t('publicRestaurant.preparingBill')
                    : t('publicRestaurant.viewBillPay')}
                </button>
              )}
            </div>
          </section>
        )}
        {order.status === 'COMPLETED' && (
          <RestaurantReviewForm trackingToken={token} />
        )}
      </section>
    </main>
  );
}

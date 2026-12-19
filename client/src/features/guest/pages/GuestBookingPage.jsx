import { useRef, useState } from 'react';
import {
  BedDouble,
  CalendarDays,
  CheckCircle2,
  UsersRound,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { useTranslation } from '../../../i18n';
import {
  useCreateGuestReservationMutation,
  useListGuestAvailableRoomsQuery,
} from '../guestReservationApi';
import { PricingToggle } from '../../pricing/pricing.jsx';
import { formatMoney } from '../../pricing/pricingUtils.js';
import { useGetPublicPricingQuery } from '../../pricing/pricingApi';
import { bedTypeLabel } from '../../rooms/bedTypeLabel';

const key = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const validId = (value) => /^[a-f\d]{24}$/i.test(value || '');
const bedLabel = (room, t) =>
  room.roomTypeRef?.bedConfiguration
    ?.map((bed) => `${bed.quantity} x ${bedTypeLabel(bed.bedType, t)}`)
    .filter(Boolean)
    .join(', ');

export default function GuestBookingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [showInclusive, setShowInclusive] = useState(
    () => localStorage.getItem('getheva:show-prices-with-taxes') !== 'false',
  );
  const { data: pricingData } = useGetPublicPricingQuery();
  const pricing = pricingData?.data || {};
  const requested = params.get('roomTypeId') || '';
  const [values, setValues] = useState({
    roomTypeId: validId(requested) ? requested : '',
    roomId: '',
    checkInDate: '',
    checkOutDate: '',
    numberOfGuests: '1',
    specialRequests: '',
  });
  const [search, setSearch] = useState(null);
  const [message, setMessage] = useState('');
  const [created, setCreated] = useState(null);
  const args = search || {
    roomTypeId: '',
    checkInDate: '',
    checkOutDate: '',
    numberOfGuests: '',
  };
  const availability = useListGuestAvailableRoomsQuery(args, { skip: !search });
  const [createReservation, createState] = useCreateGuestReservationMutation();
  const reservationKey = useRef(key());
  const rooms = availability.data?.data?.rooms || [];
  const selected = rooms.find((room) => room._id === values.roomId);
  const update = (field, value) => {
    setValues((current) => ({
      ...current,
      [field]: value,
      ...(field === 'roomId' ? {} : { roomId: '' }),
    }));
    setSearch(null);
  };
  const searchRooms = (event) => {
    event.preventDefault();
    if (
      !values.checkInDate ||
      !values.checkOutDate ||
      values.checkOutDate <= values.checkInDate
    )
      return setMessage('Select a valid stay date range.');
    if (Number(values.numberOfGuests) < 1)
      return setMessage('Enter at least one guest.');
    setMessage('');
    setValues((current) => ({ ...current, roomId: '' }));
    setSearch({
      roomTypeId: values.roomTypeId,
      checkInDate: values.checkInDate,
      checkOutDate: values.checkOutDate,
      numberOfGuests: values.numberOfGuests,
    });
  };
  const create = async () => {
    if (!selected) return setMessage('Select a room first.');
    try {
      const result = await createReservation({
        body: {
          roomId: selected._id,
          checkInDate: values.checkInDate,
          checkOutDate: values.checkOutDate,
          numberOfGuests: Number(values.numberOfGuests),
          specialRequests: values.specialRequests.trim() || undefined,
        },
        idempotencyKey: reservationKey.current,
      }).unwrap();
      setCreated(result.data.reservation);
    } catch (error) {
      setMessage(error?.data?.message || 'Reservation could not be created.');
    }
  };
  const setPreference = (value) => {
    setShowInclusive(value);
    localStorage.setItem('getheva:show-prices-with-taxes', String(value));
  };
  const amount = (room) =>
    showInclusive
      ? room.pricing?.totalAmount
      : (room.pricing?.baseAmount ?? room.pricePerNight);
  const currency = (room) =>
    room.pricing?.currency || pricing.currency || 'ETB';
  return (
    <main className="min-h-screen bg-app-bg text-text">
      <section className="mx-auto max-w-5xl px-5 py-12 md:px-10 md:py-16">
        <Link
          to="/rooms"
          className="text-sm font-semibold text-brand hover:underline"
        >
          ← {t('public.rooms')}
        </Link>
        <header className="mt-5">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">
            {t('public.bookNow')}
          </p>
          <h1 className="mt-2 font-heading text-4xl font-bold text-brand">
            {t('reservations.createTitle')}
          </h1>
          <p className="mt-3 text-text-secondary">
            {t('reservations.createDescription')}
          </p>
          <div className="mt-5">
            <PricingToggle value={showInclusive} onChange={setPreference} />
          </div>
        </header>
        {created ? (
          <section className="mt-10 rounded-card border border-success/30 bg-success-soft p-8 shadow-card">
            <CheckCircle2 className="text-success-dark" size={30} />
            <h2 className="mt-4 font-heading text-2xl font-bold text-success-dark">
              {t('reservations.createSuccess')}
            </h2>
            <p className="mt-3 text-sm text-text-secondary">
              {t('reservations.reference')}:{' '}
              <strong>{created.reservationNumber || created._id}</strong>
            </p>
            <button
              type="button"
              onClick={() => navigate(`/guest/reservations/${created._id}`)}
              className="mt-6 rounded-control bg-brand px-4 py-2.5 font-semibold text-white"
            >
              {t('reservations.view')}
            </button>
          </section>
        ) : (
          <>
            <form
              onSubmit={searchRooms}
              className="mt-10 grid gap-4 rounded-card border border-border bg-white p-6 shadow-card sm:grid-cols-3"
            >
              <label>
                <span className="mb-1 block text-sm font-semibold">
                  {t('reservations.checkIn')}
                </span>
                <input
                  required
                  type="date"
                  value={values.checkInDate}
                  onChange={(event) =>
                    update('checkInDate', event.target.value)
                  }
                  className="w-full rounded-control border border-border px-3 py-2.5"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm font-semibold">
                  {t('reservations.checkOut')}
                </span>
                <input
                  required
                  type="date"
                  value={values.checkOutDate}
                  onChange={(event) =>
                    update('checkOutDate', event.target.value)
                  }
                  className="w-full rounded-control border border-border px-3 py-2.5"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm font-semibold">
                  {t('reservations.numberOfGuests')}
                </span>
                <input
                  required
                  min="1"
                  type="number"
                  value={values.numberOfGuests}
                  onChange={(event) =>
                    update('numberOfGuests', event.target.value)
                  }
                  className="w-full rounded-control border border-border px-3 py-2.5"
                />
              </label>
              <div className="sm:col-span-3">
                {message && (
                  <p className="text-sm text-danger" role="alert">
                    {message}
                  </p>
                )}
                <button className="mt-2 inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 font-semibold text-white">
                  <CalendarDays size={16} />
                  {t('guestBooking.search')}
                </button>
              </div>
            </form>
            {search && (
              <section className="mt-6 rounded-card border border-border bg-white p-6 shadow-card">
                <h2 className="font-heading text-2xl font-bold text-brand">
                  {t('guestBooking.availableRooms')}
                </h2>
                {availability.isLoading && (
                  <p className="mt-4 text-sm text-text-muted">
                    Loading available rooms…
                  </p>
                )}
                {availability.isError && (
                  <p className="mt-4 text-sm text-danger">
                    Rooms could not be loaded.
                  </p>
                )}
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  {rooms.map((room) => (
                    <article
                      key={room._id}
                      className={`rounded-card border p-5 ${selected?._id === room._id ? 'border-brand bg-brand-soft' : 'border-border'}`}
                    >
                      <div className="flex justify-between gap-3">
                        <div>
                          <h3 className="font-heading text-lg font-bold">
                            {room.roomNumber}
                          </h3>
                          <p className="text-sm text-text-secondary">
                            {room.roomTypeRef?.name || room.roomType}
                          </p>
                        </div>
                        <UsersRound size={19} className="text-brand" />
                      </div>
                      <div className="mt-4 flex flex-wrap gap-3 text-xs text-text-secondary">
                        <span>{room.capacity} guests</span>
                        {bedLabel(room) && (
                          <span className="inline-flex items-center gap-1">
                            <BedDouble size={14} />
                            {bedLabel(room)}
                          </span>
                        )}
                      </div>
                      <p className="mt-4 text-2xl font-bold text-brand">
                        {formatMoney(amount(room), currency(room))}
                        <span className="text-sm font-normal text-text-muted">
                          {' '}
                          / night
                          {showInclusive
                            ? ' · taxes included'
                            : ' · before taxes and fees'}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setValues((current) => ({
                            ...current,
                            roomId: room._id,
                          }))
                        }
                        className="mt-4 rounded-control border border-brand px-3 py-2 text-sm font-semibold text-brand"
                      >
                        {selected?._id === room._id
                          ? 'Selected'
                          : t('guestBooking.selectRoom')}
                      </button>
                    </article>
                  ))}
                </div>
                {selected && (
                  <div className="mt-8 border-t border-border pt-6">
                    <h2 className="font-heading text-xl font-bold text-brand">
                      {t('guestBooking.bookingSummary')}
                    </h2>
                    <p className="mt-3 text-sm text-text-secondary">
                      {selected.roomNumber} · {values.checkInDate} –{' '}
                      {values.checkOutDate}
                    </p>
                    <label className="mt-5 block text-sm font-semibold">
                      {t('reservations.specialRequests')}
                      <textarea
                        rows="3"
                        value={values.specialRequests}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            specialRequests: event.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-control border border-border p-3"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={create}
                      disabled={createState.isLoading}
                      className="mt-4 rounded-control bg-brand px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                    >
                      {createState.isLoading
                        ? 'Creating…'
                        : t('reservations.createAction')}
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}

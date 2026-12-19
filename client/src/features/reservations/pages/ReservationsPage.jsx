import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useTranslation } from '../../../i18n';
import FeedbackToast from '../../../components/ui/FeedbackToast';
import Dialog from '../../../components/ui/Dialog';
import PermissionGate from '../../auth/PermissionGate';
import { selectHasPermission } from '../../auth/authSelectors';
import { useListRoomsQuery, useListRoomTypesQuery } from '../../rooms/roomsApi';
import {
  useCheckInReservationMutation,
  useCheckOutReservationMutation,
  useConfirmReservationMutation,
  useCreateGroupReservationMutation,
  useCreateMasterFolioMutation,
  useCreateReservationMutation,
  useGetReservationQuery,
  useListCustomersQuery,
  useListReservationsQuery,
  useUpdateReservationMutation,
} from '../reservationApi';

const statuses = [
  'PENDING',
  'CONFIRMED',
  'EXPIRED',
  'CANCELLED',
  'CHECKED_IN',
  'CHECKED_OUT',
];
const statusClasses = {
  PENDING: 'bg-warning-soft text-warning-dark',
  CONFIRMED: 'bg-success-soft text-success-dark',
  EXPIRED: 'bg-surface-muted text-text-secondary',
  CANCELLED: 'bg-danger-soft text-danger',
  CHECKED_IN: 'bg-info-soft text-info-dark',
  CHECKED_OUT: 'bg-brand-soft text-brand',
};
const errorMessage = (error, fallback) =>
  error?.data?.message || error?.data?.error?.message || fallback;
const newIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const isUncertainFailure = (error) =>
  error?.status === 'FETCH_ERROR' ||
  error?.status === 'TIMEOUT_ERROR' ||
  Number(error?.status) >= 500;

function ReservationStatus({ status, t }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses[status] || 'bg-surface-muted text-text-secondary'}`}
    >
      {t(`reservations.statuses.${status}`)}
    </span>
  );
}
function ReservationLifecycleActions({ reservation, t, onChanged }) {
  const [confirmReservation, { isLoading: confirming }] =
    useConfirmReservationMutation();
  const [checkInReservation, { isLoading: checkingIn }] =
    useCheckInReservationMutation();
  const [checkOutReservation, { isLoading: checkingOut }] =
    useCheckOutReservationMutation();
  const busy = confirming || checkingIn || checkingOut;
  const key = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const run = async (operation, message, confirmation) => {
    if (confirmation && !window.confirm(confirmation)) return;
    try {
      await operation({ id: reservation._id, idempotencyKey: key() }).unwrap();
      onChanged(message);
    } catch (error) {
      onChanged(errorMessage(error, t('reservations.lifecycleError')), 'error');
    }
  };
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      <PermissionGate permission="reservations:confirm">
        {reservation.status === 'PENDING' && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(
                confirmReservation,
                t('reservations.confirmSuccess'),
                t('reservations.confirmPrompt'),
              )
            }
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {confirming
              ? t('reservations.saving')
              : t('reservations.confirmAction')}
          </button>
        )}
      </PermissionGate>
      <PermissionGate permission="reservations:check-in">
        {reservation.status === 'CONFIRMED' && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(
                checkInReservation,
                t('reservations.checkInSuccess'),
                t('reservations.checkInPrompt'),
              )
            }
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {checkingIn
              ? t('reservations.saving')
              : t('reservations.checkInAction')}
          </button>
        )}
      </PermissionGate>
      <PermissionGate permission="reservations:check-out">
        {reservation.status === 'CHECKED_IN' && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(
                checkOutReservation,
                t('reservations.checkOutSuccess'),
                t('reservations.checkOutPrompt'),
              )
            }
            className="rounded-control border border-brand/30 px-4 py-2.5 text-sm font-semibold text-brand disabled:opacity-50"
          >
            {checkingOut
              ? t('reservations.saving')
              : t('reservations.checkOutAction')}
          </button>
        )}
      </PermissionGate>
    </div>
  );
}

function IndividualReservationForm({ reservation, onClose, onSuccess, t }) {
  const inputDate = (value) =>
    value ? new Date(value).toISOString().slice(0, 10) : '';
  const [values, setValues] = useState(() =>
    reservation
      ? {
          customerId: reservation.customer?._id || reservation.customer || '',
          roomId: reservation.room?._id || reservation.room || '',
          checkInDate: inputDate(reservation.checkInDate),
          checkOutDate: inputDate(reservation.checkOutDate),
          numberOfGuests: String(reservation.numberOfGuests || 1),
          specialRequests: reservation.specialRequests || '',
        }
      : {
          customerId: '',
          roomId: '',
          checkInDate: '',
          checkOutDate: '',
          numberOfGuests: '1',
          specialRequests: '',
        },
  );
  const [validation, setValidation] = useState('');
  const attemptRef = useRef({ key: null, payload: null });
  const [uncertain, setUncertain] = useState(false);
  const [createReservation, { isLoading, error }] =
    useCreateReservationMutation();
  const [updateReservation, { isLoading: isUpdating, error: updateError }] =
    useUpdateReservationMutation();
  const {
    data: customerData,
    isLoading: customersLoading,
    isError: customersError,
  } = useListCustomersQuery();
  const {
    data: roomData,
    isLoading: roomsLoading,
    isError: roomsError,
  } = useListRoomsQuery({ page: 1, limit: 100 });
  const customers = customerData?.data?.customers || [];
  const rooms = roomData?.data?.rooms || [];
  const set = (key, value) =>
    setValues((current) => ({ ...current, [key]: value }));
  const editing = Boolean(reservation);
  const saving = isLoading || isUpdating;
  const submit = async (event) => {
    event.preventDefault();
    const guests = Number(values.numberOfGuests);
    if (
      !values.customerId ||
      !values.roomId ||
      !values.checkInDate ||
      !values.checkOutDate ||
      !Number.isInteger(guests) ||
      guests < 1
    )
      return setValidation(t('reservations.formRequired'));
    if (values.checkOutDate <= values.checkInDate)
      return setValidation(t('reservations.invalidStayDates'));
    setValidation('');
    const body = {
      ...values,
      numberOfGuests: guests,
      specialRequests: values.specialRequests.trim() || undefined,
    };
    const payload = JSON.stringify(body);
    if (
      !attemptRef.current.key ||
      (attemptRef.current.payload && attemptRef.current.payload !== payload)
    ) {
      attemptRef.current = { key: newIdempotencyKey(), payload };
    }
    try {
      if (editing)
        await updateReservation({
          id: reservation._id,
          body,
          idempotencyKey: attemptRef.current.key,
        }).unwrap();
      else
        await createReservation({
          body,
          idempotencyKey: attemptRef.current.key,
        }).unwrap();
      attemptRef.current = { key: null, payload: null };
      setUncertain(false);
      onSuccess();
      onClose();
    } catch (requestError) {
      setUncertain(isUncertainFailure(requestError));
      if (!isUncertainFailure(requestError))
        attemptRef.current = { key: null, payload: null };
    }
  };
  const loadingOptions = customersLoading || roomsLoading;
  const requestError = editing ? updateError : error;
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="reservation-form-title"
      className="max-w-2xl p-6"
      closeOnBackdrop={!saving}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="reservation-form-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t(editing ? 'reservations.editTitle' : 'reservations.createTitle')}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {t(
              editing
                ? 'reservations.editDescription'
                : 'reservations.createDescription',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t('reservations.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={19} />
        </button>
      </div>
      {customersError || roomsError ? (
        <p
          className="mt-5 rounded-control border border-danger/25 bg-danger-soft p-3 text-sm text-danger"
          role="alert"
        >
          {t('reservations.optionsError')}
        </p>
      ) : null}
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.guest')}
            </span>
            <select
              value={values.customerId}
              onChange={(event) => set('customerId', event.target.value)}
              disabled={loadingOptions || saving}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">
                {customersLoading
                  ? t('reservations.loadingOptions')
                  : t('reservations.selectGuest')}
              </option>
              {customers.map((customer) => (
                <option key={customer._id} value={customer._id}>
                  {customer.firstName} {customer.lastName} — {customer.email}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.room')}
            </span>
            <select
              value={values.roomId}
              onChange={(event) => set('roomId', event.target.value)}
              disabled={loadingOptions || saving}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">
                {roomsLoading
                  ? t('reservations.loadingOptions')
                  : t('reservations.selectRoom')}
              </option>
              {rooms.map((room) => (
                <option key={room._id} value={room._id}>
                  {room.roomNumber} —{' '}
                  {room.roomTypeRef?.name ||
                    room.roomType ||
                    t('reservations.unavailable')}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.checkIn')}
            </span>
            <input
              type="date"
              value={values.checkInDate}
              onChange={(event) => set('checkInDate', event.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.checkOut')}
            </span>
            <input
              type="date"
              value={values.checkOutDate}
              onChange={(event) => set('checkOutDate', event.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
        </div>
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('reservations.numberOfGuests')}
          </span>
          <input
            type="number"
            min="1"
            step="1"
            value={values.numberOfGuests}
            onChange={(event) => set('numberOfGuests', event.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('reservations.specialRequests')}
          </span>
          <textarea
            rows="3"
            value={values.specialRequests}
            onChange={(event) => set('specialRequests', event.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
        </label>
        {validation && (
          <p className="text-sm text-danger" role="alert">
            {validation}
          </p>
        )}
        {requestError && (
          <p className="text-sm text-danger" role="alert">
            {uncertain
              ? t('reservations.uncertainError')
              : errorMessage(
                  requestError,
                  t(
                    editing
                      ? 'reservations.updateError'
                      : 'reservations.createError',
                  ),
                )}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving || loadingOptions || customersError || roomsError}
            className="inline-flex items-center justify-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            <Plus size={17} />
            {saving
              ? t('reservations.saving')
              : t(
                  editing
                    ? 'reservations.saveChanges'
                    : 'reservations.createAction',
                )}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function GroupReservationForm({ onClose, onSuccess, t }) {
  const canCreateMaster = useSelector(
    selectHasPermission('group-reservations:update'),
  );
  const [values, setValues] = useState({
    name: '',
    organizerCustomer: '',
    masterFolio: false,
    members: [
      {
        customerId: '',
        roomId: '',
        checkInDate: '',
        checkOutDate: '',
        numberOfGuests: '1',
        specialRequests: '',
      },
    ],
  });
  const [validation, setValidation] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [createdGroupId, setCreatedGroupId] = useState(null);
  const [createdGroupPayload, setCreatedGroupPayload] = useState(null);
  const attemptRef = useRef({ key: null, payload: null });
  const masterAttemptRef = useRef({ key: null, groupId: null });
  const [createGroup, { isLoading: creating }] =
    useCreateGroupReservationMutation();
  const [createMaster, { isLoading: creatingMaster }] =
    useCreateMasterFolioMutation();
  const {
    data: customerData,
    isLoading: customersLoading,
    isError: customersError,
  } = useListCustomersQuery();
  const {
    data: roomData,
    isLoading: roomsLoading,
    isError: roomsError,
  } = useListRoomsQuery({ page: 1, limit: 100 });
  const customers = customerData?.data?.customers || [];
  const rooms = roomData?.data?.rooms || [];
  const loadingOptions = customersLoading || roomsLoading;
  const saving = creating || creatingMaster;
  const set = (key, value) =>
    setValues((current) => ({ ...current, [key]: value }));
  const setMember = (index, key, value) =>
    setValues((current) => ({
      ...current,
      members: current.members.map((member, memberIndex) =>
        memberIndex === index ? { ...member, [key]: value } : member,
      ),
    }));
  const addMember = () =>
    setValues((current) => ({
      ...current,
      members: [
        ...current.members,
        {
          customerId: '',
          roomId: '',
          checkInDate: '',
          checkOutDate: '',
          numberOfGuests: '1',
          specialRequests: '',
        },
      ],
    }));
  const submit = async (event) => {
    event.preventDefault();
    if (
      !values.name.trim() ||
      !values.organizerCustomer ||
      !values.members.length
    )
      return setValidation(t('reservations.groupRequired'));
    if (
      values.members.some(
        (member) =>
          !member.customerId ||
          !member.roomId ||
          !member.checkInDate ||
          !member.checkOutDate ||
          member.checkOutDate <= member.checkInDate ||
          !Number.isInteger(Number(member.numberOfGuests)) ||
          Number(member.numberOfGuests) < 1,
      )
    )
      return setValidation(t('reservations.groupMemberRequired'));
    setValidation('');
    setSubmitError('');
    const body = {
      name: values.name.trim(),
      organizerCustomer: values.organizerCustomer,
      billingMode: 'SEPARATE',
      members: values.members.map((member) => ({
        ...member,
        numberOfGuests: Number(member.numberOfGuests),
        specialRequests: member.specialRequests.trim() || undefined,
      })),
    };
    const payload = JSON.stringify(body);
    if (attemptRef.current.payload !== payload)
      attemptRef.current = { key: newIdempotencyKey(), payload };
    if (createdGroupPayload && createdGroupPayload !== payload) {
      setCreatedGroupId(null);
      setCreatedGroupPayload(null);
      masterAttemptRef.current = { key: null, groupId: null };
    }
    let groupId =
      createdGroupId && createdGroupPayload === payload ? createdGroupId : null;
    try {
      if (!groupId) {
        const result = await createGroup({
          body,
          idempotencyKey: attemptRef.current.key,
        }).unwrap();
        groupId = result?.data?.groupReservation?._id;
        if (groupId) {
          setCreatedGroupId(groupId);
          setCreatedGroupPayload(payload);
        }
      }
      if (values.masterFolio && canCreateMaster && groupId) {
        if (masterAttemptRef.current.groupId !== groupId)
          masterAttemptRef.current = { key: newIdempotencyKey(), groupId };
        await createMaster({
          groupId,
          idempotencyKey: masterAttemptRef.current.key,
        }).unwrap();
        masterAttemptRef.current = { key: null, groupId: null };
      }
      attemptRef.current = { key: null, payload: null };
      onSuccess(groupId);
      onClose();
    } catch (error) {
      setSubmitError(
        groupId && values.masterFolio && canCreateMaster
          ? t('reservations.masterFolioError')
          : errorMessage(error, t('reservations.groupCreateError')),
      );
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="group-reservation-form-title"
      className="max-w-3xl p-6"
      closeOnBackdrop={!saving}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="group-reservation-form-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('reservations.groupCreateTitle')}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {t('reservations.groupCreateDescription')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t('reservations.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={19} />
        </button>
      </div>
      {customersError || roomsError ? (
        <p
          className="mt-5 rounded-control border border-danger/25 bg-danger-soft p-3 text-sm text-danger"
          role="alert"
        >
          {t('reservations.optionsError')}
        </p>
      ) : null}
      <form onSubmit={submit} className="mt-6 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.groupName')}
            </span>
            <input
              value={values.name}
              onChange={(event) => set('name', event.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.organizer')}
            </span>
            <select
              value={values.organizerCustomer}
              onChange={(event) => set('organizerCustomer', event.target.value)}
              disabled={loadingOptions || saving}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">
                {customersLoading
                  ? t('reservations.loadingOptions')
                  : t('reservations.selectOrganizer')}
              </option>
              {customers.map((customer) => (
                <option key={customer._id} value={customer._id}>
                  {customer.firstName} {customer.lastName} — {customer.email}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="rounded-control border border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-lg font-semibold text-text">
                {t('reservations.groupMembers')}
              </h3>
              <p className="mt-1 text-sm text-text-secondary">
                {t('reservations.groupMembersDescription')}
              </p>
            </div>
            <button
              type="button"
              onClick={addMember}
              disabled={saving}
              className="rounded-control border border-brand/30 px-3 py-2 text-sm font-semibold text-brand"
            >
              {t('reservations.addMember')}
            </button>
          </div>
          <div className="mt-4 space-y-4">
            {values.members.map((member, index) => (
              <div
                key={index}
                className="rounded-control border border-border bg-app-bg p-4"
              >
                <p className="mb-3 text-sm font-semibold text-brand">
                  {t('reservations.memberNumber', { number: index + 1 })}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.guest')}
                    </span>
                    <select
                      value={member.customerId}
                      onChange={(event) =>
                        setMember(index, 'customerId', event.target.value)
                      }
                      disabled={loadingOptions || saving}
                      className="w-full rounded-control border border-border bg-white px-3 py-2.5"
                    >
                      <option value="">{t('reservations.selectGuest')}</option>
                      {customers.map((customer) => (
                        <option key={customer._id} value={customer._id}>
                          {customer.firstName} {customer.lastName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.room')}
                    </span>
                    <select
                      value={member.roomId}
                      onChange={(event) =>
                        setMember(index, 'roomId', event.target.value)
                      }
                      disabled={loadingOptions || saving}
                      className="w-full rounded-control border border-border bg-white px-3 py-2.5"
                    >
                      <option value="">{t('reservations.selectRoom')}</option>
                      {rooms.map((room) => (
                        <option key={room._id} value={room._id}>
                          {room.roomNumber} —{' '}
                          {room.roomTypeRef?.name ||
                            room.roomType ||
                            t('reservations.unavailable')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.checkIn')}
                    </span>
                    <input
                      type="date"
                      value={member.checkInDate}
                      onChange={(event) =>
                        setMember(index, 'checkInDate', event.target.value)
                      }
                      disabled={saving}
                      className="w-full rounded-control border border-border px-3 py-2.5"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.checkOut')}
                    </span>
                    <input
                      type="date"
                      value={member.checkOutDate}
                      onChange={(event) =>
                        setMember(index, 'checkOutDate', event.target.value)
                      }
                      disabled={saving}
                      className="w-full rounded-control border border-border px-3 py-2.5"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.numberOfGuests')}
                    </span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={member.numberOfGuests}
                      onChange={(event) =>
                        setMember(index, 'numberOfGuests', event.target.value)
                      }
                      disabled={saving}
                      className="w-full rounded-control border border-border px-3 py-2.5"
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="mb-1 block text-sm font-semibold text-text">
                      {t('reservations.specialRequests')}
                    </span>
                    <textarea
                      rows="2"
                      value={member.specialRequests}
                      onChange={(event) =>
                        setMember(index, 'specialRequests', event.target.value)
                      }
                      disabled={saving}
                      className="w-full rounded-control border border-border px-3 py-2.5"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
        {canCreateMaster && (
          <label className="flex items-start gap-3 rounded-control border border-brand/20 bg-brand-soft p-4">
            <input
              type="checkbox"
              checked={values.masterFolio}
              onChange={(event) => set('masterFolio', event.target.checked)}
              disabled={saving}
              className="mt-1"
            />
            <span>
              <span className="block font-semibold text-text">
                {t('reservations.createMasterFolio')}
              </span>
              <span className="mt-1 block text-sm text-text-secondary">
                {t('reservations.createMasterFolioDescription')}
              </span>
            </span>
          </label>
        )}{' '}
        {validation && (
          <p className="text-sm text-danger" role="alert">
            {validation}
          </p>
        )}
        {submitError && (
          <p className="text-sm text-danger" role="alert">
            {submitError}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving || loadingOptions || customersError || roomsError}
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving
              ? t('reservations.saving')
              : t('reservations.createGroupAction')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DialogTypeSelector({
  type,
  setType,
  canCreateIndividual,
  canCreateGroup,
  t,
}) {
  const [dialogPanel, setDialogPanel] = useState(null);
  useEffect(() => {
    // The Dialog is rendered through a portal; resolve its mounted panel after the child portal commits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDialogPanel(document.querySelector('.dialog-backdrop .dialog-panel'));
  }, [type]);
  if (!dialogPanel) return null;
  return createPortal(
    <div className="border-b border-border bg-white p-4">
      <label
        htmlFor="reservation-type-select"
        className="mb-1 block text-sm font-semibold text-text"
      >
        {t('reservations.reservationType')}
      </label>
      <select
        id="reservation-type-select"
        value={type}
        onChange={(event) => setType(event.target.value)}
        className="w-full rounded-control border border-border bg-white px-3 py-2.5"
      >
        {canCreateIndividual && (
          <option value="individual">
            {t('reservations.createIndividual')}
          </option>
        )}
        {canCreateGroup && (
          <option value="group">{t('reservations.createGroup')}</option>
        )}
      </select>
    </div>,
    dialogPanel,
  );
}

function ReservationCreationForm({ onClose, onSuccess, t }) {
  const canCreateIndividual = useSelector(
    selectHasPermission('reservations:create'),
  );
  const canCreateGroup = useSelector(
    selectHasPermission('group-reservations:create'),
  );
  const [type, setType] = useState(
    canCreateIndividual ? 'individual' : 'group',
  );
  return (
    <div>
      {type === 'group' ? (
        <GroupReservationForm onClose={onClose} onSuccess={onSuccess} t={t} />
      ) : (
        <IndividualReservationForm
          onClose={onClose}
          onSuccess={onSuccess}
          t={t}
        />
      )}
      <DialogTypeSelector
        type={type}
        setType={setType}
        canCreateIndividual={canCreateIndividual}
        canCreateGroup={canCreateGroup}
        t={t}
      />
    </div>
  );
}

function ReservationDetails({ id, onClose, onEdit, onChanged, t }) {
  const { data, isLoading, isError, refetch } = useGetReservationQuery(id);
  const reservation = data?.data?.reservation;
  const formatDate = (value) =>
    value
      ? new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(new Date(value))
      : t('reservations.unavailable');
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="reservation-details-title"
      className="max-w-2xl p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="reservation-details-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('reservations.detailsTitle')}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {t('reservations.detailsDescription')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('reservations.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={19} />
        </button>
      </div>
      {isLoading ? (
        <p className="mt-6 text-sm text-text-muted" role="status">
          {t('reservations.loadingDetails')}
        </p>
      ) : isError || !reservation ? (
        <div className="mt-6">
          <p className="text-sm text-danger" role="alert">
            {t('reservations.detailsError')}
          </p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            {t('common.tryAgain')}
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.reference')}
              </dt>
              <dd className="mt-1 font-semibold text-text">
                {reservation.reservationNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.status')}
              </dt>
              <dd className="mt-1">
                <ReservationStatus status={reservation.status} t={t} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.guest')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {reservation.customer
                  ? `${reservation.customer.firstName} ${reservation.customer.lastName}`
                  : t('reservations.unavailable')}
                <span className="block text-xs text-text-muted">
                  {reservation.customer?.email || ''}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.room')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {reservation.room?.roomNumber || t('reservations.unavailable')}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.checkIn')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {formatDate(reservation.checkInDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.checkOut')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {formatDate(reservation.checkOutDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('reservations.numberOfGuests')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {reservation.numberOfGuests}
              </dd>
            </div>
            {reservation.totalAmount != null && (
              <div>
                <dt className="text-xs font-semibold uppercase text-text-muted">
                  {t('reservations.total')}
                </dt>
                <dd className="mt-1 text-text-secondary">
                  {reservation.totalAmount}{' '}
                  {reservation.room?.roomTypeRef?.currency || ''}
                </dd>
              </div>
            )}
            {reservation.specialRequests && (
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase text-text-muted">
                  {t('reservations.specialRequests')}
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-text-secondary">
                  {reservation.specialRequests}
                </dd>
              </div>
            )}
          </dl>
          <PermissionGate permission="reservations:update">
            <button
              type="button"
              onClick={() => onEdit(reservation)}
              disabled={
                !['PENDING', 'CONFIRMED'].includes(reservation.status) ||
                Boolean(reservation.groupReservation)
              }
              className="mt-6 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('reservations.editAction')}
            </button>
          </PermissionGate>
          <ReservationLifecycleActions
            reservation={reservation}
            t={t}
            onChanged={(message, tone = 'success') => {
              onChanged(message, tone);
              if (tone === 'success') refetch();
            }}
          />
        </>
      )}
    </Dialog>
  );
}

function ReservationPaymentStatus({ status, t }) {
  const styles = {
    PAID: 'border-success/20 bg-success-soft text-success-dark',
    PARTIAL: 'border-warning/20 bg-warning-soft text-warning-dark',
    PENDING: 'border-border bg-app-bg text-text-muted',
  };
  const labels = {
    PAID: 'paidStatus',
    PARTIAL: 'partialStatus',
    PENDING: 'pendingStatus',
  };
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[status] || styles.PENDING}`}
    >
      {t(`reservationWorkspace.${labels[status] || labels.PENDING}`)}
    </span>
  );
}

function ReservationTable({ reservations, onView, formatDate, t }) {
  const money = (value) =>
    `${Number(value || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ETB`;

  return (
    <div className="w-full overflow-x-auto rounded-card">
      <table className="hidden min-w-[1550px] w-full table-fixed text-left text-sm lg:table">
        <colgroup>
          <col className="w-[125px]" />
          <col className="w-[190px]" />
          <col className="w-[125px]" />
          <col className="w-[230px]" />
          <col className="w-[75px]" />
          <col className="w-[145px]" />
          <col className="w-[145px]" />
          <col className="w-[145px]" />
          <col className="w-[125px]" />
          <col className="w-[125px]" />
          <col className="w-[120px]" />
        </colgroup>

        <thead className="border-b border-border bg-app-bg text-xs uppercase tracking-wide text-text-muted">
          <tr>
            {[
              'reference',
              'guest',
              'room',
              'stay',
              'guests',
              'total',
              'paid',
              'balance',
              'payment',
              'status',
              'actions',
            ].map((column) => (
              <th key={column} className="px-3 py-4 font-semibold">
                {t(`reservationWorkspace.columns.${column}`)}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {reservations.map((reservation) => {
            const guest = reservation.customer
              ? `${reservation.customer.firstName || ''} ${reservation.customer.lastName || ''}`.trim()
              : t('reservationWorkspace.unavailable');

            const roomType =
              reservation.room?.roomTypeRef?.name ||
              reservation.room?.roomType ||
              t('reservationWorkspace.unavailable');

            return (
              <tr
                key={reservation._id}
                className="transition-colors hover:bg-brand-soft/40"
              >
                <td className="break-words px-3 py-4">
                  <button
                    type="button"
                    onClick={() => onView(reservation._id)}
                    className="font-semibold text-brand hover:underline focus:outline-none focus:ring-2 focus:ring-brand/30"
                  >
                    {reservation.reservationNumber ||
                      t('reservationWorkspace.unavailable')}
                  </button>
                </td>

                <td className="break-words px-3 py-4">
                  <span className="font-medium text-text">{guest}</span>
                  <span className="mt-1 block break-all text-xs text-text-muted">
                    {reservation.customer?.email || ''}
                  </span>
                </td>

                <td className="break-words px-3 py-4">
                  <span className="font-medium text-text">
                    {reservation.room?.roomNumber ||
                      t('reservationWorkspace.unavailable')}
                  </span>
                  <span className="mt-1 block text-xs text-text-muted">
                    {roomType}
                  </span>
                </td>

                <td className="whitespace-nowrap px-3 py-4 text-text-secondary">
                  {formatDate(reservation.checkInDate)}
                  <span className="mx-1 text-text-muted">→</span>
                  {formatDate(reservation.checkOutDate)}
                </td>

                <td className="px-3 py-4 text-text-secondary">
                  {reservation.numberOfGuests}
                </td>

                <td className="whitespace-nowrap px-3 py-4 font-medium text-text">
                  {money(reservation.totalCharges ?? reservation.totalAmount)}
                </td>

                <td className="whitespace-nowrap px-3 py-4 text-text-secondary">
                  {money(reservation.amountPaid)}
                </td>

                <td className="whitespace-nowrap px-3 py-4 font-medium text-brand">
                  {money(reservation.balanceDue)}
                </td>

                <td className="px-3 py-4">
                  <ReservationPaymentStatus
                    status={reservation.paymentStatus}
                    t={t}
                  />
                </td>

                <td className="px-3 py-4">
                  <ReservationStatus status={reservation.status} t={t} />
                </td>

                <td className="px-3 py-4">
                  <button
                    type="button"
                    onClick={() => onView(reservation._id)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-control border border-border bg-white px-3 py-2 text-xs font-semibold text-brand transition-colors hover:border-brand hover:bg-brand-soft"
                  >
                    <Eye size={15} />
                    {t('reservationWorkspace.view')}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReservationMobileList({ reservations, onView, formatDate, t }) {
  return (
    <div className="space-y-3 p-3 lg:hidden">
      {reservations.map((reservation) => (
        <article
          key={reservation._id}
          className="rounded-control border border-border bg-white p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => onView(reservation._id)}
                className="font-semibold text-brand"
              >
                {reservation.reservationNumber}
              </button>
              <p className="mt-1 text-sm text-text">
                {reservation.customer
                  ? `${reservation.customer.firstName || ''} ${reservation.customer.lastName || ''}`.trim()
                  : t('reservationWorkspace.unavailable')}
              </p>
            </div>
            <ReservationStatus status={reservation.status} t={t} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-text-muted">
                {t('reservationWorkspace.columns.room')}
              </dt>
              <dd className="mt-1 font-medium text-text">
                {reservation.room?.roomNumber ||
                  t('reservationWorkspace.unavailable')}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">
                {t('reservationWorkspace.columns.payment')}
              </dt>
              <dd className="mt-1">
                <ReservationPaymentStatus
                  status={reservation.paymentStatus}
                  t={t}
                />
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">
                {t('reservationWorkspace.columns.stay')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {formatDate(reservation.checkInDate)} →{' '}
                {formatDate(reservation.checkOutDate)}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">
                {t('reservationWorkspace.columns.balance')}
              </dt>
              <dd className="mt-1 font-medium text-brand">
                {Number(reservation.balanceDue || 0).toLocaleString()} ETB
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => onView(reservation._id)}
            className="mt-3 w-full rounded-control border border-border px-3 py-2 text-sm font-semibold text-brand"
          >
            {t('reservationWorkspace.view')}
          </button>
        </article>
      ))}
    </div>
  );
}

export default function ReservationsPage() {
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [checkInFrom, setCheckInFrom] = useState('');
  const [checkInTo, setCheckInTo] = useState('');
  const [checkOutFrom, setCheckOutFrom] = useState('');
  const [checkOutTo, setCheckOutTo] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [reservationType, setReservationType] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editingReservation, setEditingReservation] = useState(null);
  const [detailsId, setDetailsId] = useState(
    searchParams.get('reservation') || null,
  );
  const [feedback, setFeedback] = useState({ message: '', tone: 'info' });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  const filters = {
    page,
    limit: 25,
    search,
    status,
    paymentStatus,
    checkInFrom,
    checkInTo,
    checkOutFrom,
    checkOutTo,
    roomTypeId,
    reservationType,
  };
  const invalidDateRange = (from, to) => Boolean(from && to && from > to);
  const invalidDates =
    invalidDateRange(checkInFrom, checkInTo) ||
    invalidDateRange(checkOutFrom, checkOutTo);
  const { data, isLoading, isFetching, isError, refetch } =
    useListReservationsQuery(filters, { skip: invalidDates });
  const { data: roomTypeData } = useListRoomTypesQuery();
  const reservations = data?.data?.reservations || [];
  const pagination = data?.pagination;
  const roomTypes = roomTypeData?.data?.roomTypes || [];
  const hasFilters = Boolean(
    searchInput ||
    status ||
    paymentStatus ||
    checkInFrom ||
    checkInTo ||
    checkOutFrom ||
    checkOutTo ||
    roomTypeId ||
    reservationType,
  );
  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setPaymentStatus('');
    setCheckInFrom('');
    setCheckInTo('');
    setCheckOutFrom('');
    setCheckOutTo('');
    setRoomTypeId('');
    setReservationType('');
    setPage(1);
  };
  const formatDate = (value) =>
    value
      ? new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(new Date(value))
      : t('reservations.unavailable');
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
            {t('reservations.workspace')}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-brand">
            {t('reservations.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            {t('reservations.description')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {pagination && (
            <p className="text-sm text-text-muted">
              {t('reservations.resultCount', {
                count: pagination.totalReservations,
              })}
            </p>
          )}
          <PermissionGate
            anyOf={['reservations:create', 'group-reservations:create']}
          >
            <button
              type="button"
              onClick={() => {
                setEditingReservation(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              <Plus size={17} />
              {t('reservations.createAction')}
            </button>
          </PermissionGate>
        </div>
      </section>
      <section
        className="rounded-card border border-border bg-white p-4 shadow-card"
        aria-labelledby="reservation-filters-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="reservation-filters-heading"
            className="font-heading text-lg font-semibold text-text"
          >
            {t('reservations.filters')}
          </h2>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-brand hover:bg-brand-soft"
            >
              <Eraser size={16} />
              {t('reservations.clearFilters')}
            </button>
          )}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.search')}
            </span>
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                size={17}
              />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={t('reservations.searchPlaceholder')}
                className="w-full rounded-control border border-border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </span>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.status')}
            </span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm"
            >
              <option value="">{t('reservations.allStatuses')}</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {t(`reservations.statuses.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.type')}
            </span>
            <select
              value={reservationType}
              onChange={(event) => {
                setReservationType(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm"
            >
              <option value="">{t('reservations.allTypes')}</option>
              <option value="individual">{t('reservations.individual')}</option>
              <option value="group">{t('reservations.group')}</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('reservations.roomType')}
            </span>
            <select
              value={roomTypeId}
              onChange={(event) => {
                setRoomTypeId(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm"
            >
              <option value="">{t('reservations.allRoomTypes')}</option>
              {roomTypes.map((type) => (
                <option key={type._id} value={type._id}>
                  {type.name} ({type.code})
                </option>
              ))}
            </select>
          </label>
          {[
            [
              'checkInFrom',
              t('reservations.checkInFrom'),
              checkInFrom,
              setCheckInFrom,
            ],
            ['checkInTo', t('reservations.checkInTo'), checkInTo, setCheckInTo],
            [
              'checkOutFrom',
              t('reservations.checkOutFrom'),
              checkOutFrom,
              setCheckOutFrom,
            ],
            [
              'checkOutTo',
              t('reservations.checkOutTo'),
              checkOutTo,
              setCheckOutTo,
            ],
          ].map(([key, label, value, setter]) => (
            <label key={key}>
              <span className="mb-1 block text-sm font-semibold text-text">
                {label}
              </span>
              <input
                type="date"
                value={value}
                onChange={(event) => {
                  setter(event.target.value);
                  setPage(1);
                }}
                className="w-full rounded-control border border-border px-3 py-2.5 text-sm"
              />
            </label>
          ))}
        </div>
        {invalidDates && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {t('reservations.invalidDateRange')}
          </p>
        )}
      </section>
      <section className="rounded-card border border-border bg-white p-4 shadow-card">
        <label className="block max-w-xs">
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('reservationWorkspace.paymentFilter')}
          </span>
          <select
            value={paymentStatus}
            onChange={(event) => {
              setPaymentStatus(event.target.value);
              setPage(1);
            }}
            className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm"
          >
            <option value="">{t('reservationWorkspace.allPayments')}</option>
            <option value="PAID">{t('reservationWorkspace.paidStatus')}</option>
            <option value="PARTIAL">
              {t('reservationWorkspace.partialStatus')}
            </option>
            <option value="PENDING">
              {t('reservationWorkspace.pendingStatus')}
            </option>
          </select>
        </label>
      </section>
      <section
        className="overflow-hidden rounded-card border border-border bg-white shadow-card"
        aria-live="polite"
      >
        {isFetching && !isLoading && (
          <div
            className="border-b border-brand/10 bg-brand-soft px-4 py-2 text-xs font-semibold text-brand"
            role="status"
          >
            {t('reservationWorkspace.loading')}
          </div>
        )}
        {isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-14 animate-pulse rounded-control bg-app-bg"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="p-10 text-center">
            <p className="text-sm text-danger" role="alert">
              {t('reservationWorkspace.error')}
            </p>
            <button
              type="button"
              onClick={refetch}
              className="mt-4 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              {t('reservationWorkspace.retry')}
            </button>
          </div>
        ) : reservations.length === 0 ? (
          <div className="p-10 text-center">
            <h2 className="font-heading text-xl font-semibold text-text">
              {t(
                hasFilters
                  ? 'reservationWorkspace.noMatches'
                  : 'reservationWorkspace.empty',
              )}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
              {t(
                hasFilters
                  ? 'reservationWorkspace.noMatchesText'
                  : 'reservationWorkspace.emptyText',
              )}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand-soft"
                >
                  {t('reservationWorkspace.clearFilters')}
                </button>
              )}
              <PermissionGate
                anyOf={['reservations:create', 'group-reservations:create']}
              >
                <button
                  type="button"
                  onClick={() => setFormOpen(true)}
                  className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
                >
                  {t('reservations.createAction')}
                </button>
              </PermissionGate>
            </div>
          </div>
        ) : (
          <>
            <ReservationTable
              reservations={reservations}
              onView={setDetailsId}
              formatDate={formatDate}
              t={t}
            />
            <ReservationMobileList
              reservations={reservations}
              onView={setDetailsId}
              formatDate={formatDate}
              t={t}
            />
          </>
        )}
        {!isLoading &&
          !isError &&
          reservations.length > 0 &&
          pagination &&
          pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
              <p className="text-sm text-text-secondary">
                {t('reservationWorkspace.page', {
                  current: pagination.currentPage,
                  total: pagination.totalPages,
                })}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={t('reservationWorkspace.previous')}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={!pagination.hasPreviousPage || isFetching}
                  className="rounded-control border border-border p-2 text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  aria-label={t('reservationWorkspace.next')}
                  onClick={() =>
                    setPage((current) =>
                      Math.min(pagination.totalPages, current + 1),
                    )
                  }
                  disabled={!pagination.hasNextPage || isFetching}
                  className="rounded-control border border-border p-2 text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}
      </section>
      {formOpen && (
        <ReservationCreationForm
          t={t}
          onClose={() => setFormOpen(false)}
          onSuccess={() =>
            setFeedback({
              message: t('reservations.createSuccess'),
              tone: 'success',
            })
          }
        />
      )}
      {editingReservation && (
        <IndividualReservationForm
          reservation={editingReservation}
          t={t}
          onClose={() => setEditingReservation(null)}
          onSuccess={() =>
            setFeedback({
              message: t('reservations.updateSuccess'),
              tone: 'success',
            })
          }
        />
      )}
      {detailsId && (
        <ReservationDetails
          id={detailsId}
          t={t}
          onEdit={(reservation) => {
            setDetailsId(null);
            setEditingReservation(reservation);
          }}
          onChanged={(message, tone) => setFeedback({ message, tone })}
          onClose={() => setDetailsId(null)}
        />
      )}
      <FeedbackToast
        message={feedback.message}
        tone={feedback.tone}
        onDismiss={() => setFeedback({ message: '', tone: 'info' })}
      />
    </div>
  );
}

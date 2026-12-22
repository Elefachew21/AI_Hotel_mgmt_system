import { useMemo, useState } from 'react';
import { Clock3, RefreshCw, Search, UtensilsCrossed } from 'lucide-react';
import { useSelector } from 'react-redux';
import Dialog from '../../../components/ui/Dialog';
import { useTranslation } from '../../../i18n';
import { selectCurrentRole, selectPermissions } from '../../auth/authSelectors';
import {
  useAcceptKitchenTicketMutation,
  useCancelKitchenTicketMutation,
  useListKitchenChefsQuery,
  useListKitchenTicketsQuery,
  useMarkKitchenReadyMutation,
  useReassignKitchenTicketMutation,
  useStartKitchenTicketMutation,
} from '../restaurantWorkflowApi';

const columns = [
  ['PENDING', 'Pending'],
  ['PREPARING', 'Preparing'],
  ['READY', 'Ready'],
];
const makeKey = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const displayStatus = (status) => (status === 'COOKING' ? 'PREPARING' : status);
const elapsed = (value) => {
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 1000),
  );
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const formatTime = (value) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '\u2014';
const errorMessage = (error, fallback) =>
  error?.data?.message || error?.data?.error?.message || fallback;
const deadlineInfo = (dueAt) => {
  if (!dueAt) return null;
  const remaining = new Date(dueAt).getTime() - Date.now();
  const overdue = remaining <= 0;
  const minutes = Math.ceil(Math.abs(remaining) / 60000);
  return {
    overdue,
    approaching: !overdue && remaining <= 5 * 60000,
    label: overdue ? `${minutes}m overdue` : `${minutes}m remaining`,
  };
};

function Deadline({ dueAt, label, t }) {
  const info = deadlineInfo(dueAt);
  if (!info) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${info.overdue ? 'bg-danger-soft text-danger-dark' : info.approaching ? 'bg-amber-100 text-amber-800' : 'bg-surface-muted text-text-muted'}`}
    >
      <Clock3 size={12} />
      {label}: {info.label}
      {info.overdue ? ` ${'\u00b7'} ${t('kitchen.overdue')}` : ''}
    </span>
  );
}

function Ticket({
  ticket,
  onAccept,
  onStart,
  onReady,
  onCancel,
  onReassign,
  canReassign,
  canCancelPreparing,
  busy,
  workload,
  t,
}) {
  const status = displayStatus(ticket.status);
  const canCancel =
    status === 'PENDING' || (status === 'PREPARING' && canCancelPreparing);
  const chefName = ticket.assignedChef
    ? `${ticket.assignedChef.firstName || ''} ${ticket.assignedChef.lastName || ''}`.trim()
    : '';
  const [estimate, setEstimate] = useState('30');
  const [estimateError, setEstimateError] = useState('');

  return (
    <article className="rounded-card border border-border bg-white p-4 shadow-card transition-shadow hover:shadow-elevated">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
            {ticket.kotNumber}
          </p>
          <h4 className="mt-1 font-heading text-lg font-bold text-text">
            {ticket.foodOrder?.orderNumber || t('kitchen.orderUnavailable')}
          </h4>
        </div>
        <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-bold text-brand">
          {status}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        <span>Table {ticket.table?.tableNumber || '\u2014'}</span>
        <span className="inline-flex items-center gap-1">
          <Clock3 size={13} />
          {formatTime(ticket.createdAt)} {'\u00b7'} {elapsed(ticket.createdAt)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs text-text-muted">
        <span>
          {chefName
            ? `${t('kitchen.responsibleChef')}: ${chefName}`
            : t('kitchen.unassigned')}
        </span>
        <span>
          {'\u00b7'} {t('kitchen.workload')}: {workload}
        </span>
        {ticket.acceptedAt && (
          <span>
            {'\u00b7'} {t('kitchen.acceptedAt')} {formatTime(ticket.acceptedAt)}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Deadline
          dueAt={
            status === 'PENDING'
              ? ticket.acknowledgmentDueAt
              : ticket.preparationDueAt
          }
          label={
            status === 'PENDING'
              ? t('kitchen.acknowledgment')
              : t('kitchen.preparation')
          }
          t={t}
        />
      </div>
      <div className="mt-4 space-y-2 border-t border-border pt-3">
        {(ticket.items || []).length === 0 ? (
          <p className="text-sm text-text-muted">
            {t('kitchen.itemsUnavailable')}
          </p>
        ) : (
          (ticket.items || []).map((item) => (
            <div
              key={item._id}
              className="rounded-control border border-dark-border bg-dark-surface px-3 py-2 text-sm"
            >
              <p className="font-semibold text-dark-primary">
                <span className="mr-2 text-brand">
                  {item.quantity}
                  {'\u00d7'}
                </span>
                {item.name}
              </p>
              {item.modifiers?.length > 0 && (
                <p className="mt-1 text-xs text-dark-secondary">
                  {item.modifiers
                    .map(
                      (modifier) => modifier.name || modifier.label || modifier,
                    )
                    .join(', ')}
                </p>
              )}
              {item.notes && (
                <p className="mt-1 text-xs text-dark-secondary">
                  {t('kitchen.itemNote')}: {item.notes}
                </p>
              )}
            </div>
          ))
        )}
      </div>
      {ticket.foodOrder?.customerNotes && (
        <div className="mt-3 rounded-control border border-champagne/40 bg-champagne/10 p-3 text-xs text-text">
          <strong>{t('kitchen.customerInstructions')}:</strong>{' '}
          {ticket.foodOrder.customerNotes}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-text-muted">
          {Number(ticket.foodOrder?.totalAmount || 0).toLocaleString()} ETB
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          {status === 'PENDING' && !ticket.assignedChef && (
            <div className="flex items-end gap-2">
              <label className="text-xs text-text-muted">
                <span className="mb-1 block">
                  {t('kitchen.estimateMinutes')}
                </span>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  value={estimate}
                  onChange={(event) => {
                    setEstimate(event.target.value);
                    setEstimateError('');
                  }}
                  className="w-24 rounded-control border border-border px-2 py-2 text-sm"
                  aria-label="Estimated preparation minutes"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const value = Number(estimate);
                  if (!Number.isInteger(value) || value < 1 || value > 1440) {
                    setEstimateError(t('kitchen.estimateValidation'));
                    return;
                  }
                  onAccept(ticket._id, value);
                }}
                disabled={busy}
                className="rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60"
              >
                {busy ? t('kitchen.updating') : t('kitchen.acceptWithEstimate')}
              </button>
              {estimateError && (
                <span
                  className="max-w-[12rem] text-xs text-danger-dark"
                  role="alert"
                >
                  {estimateError}
                </span>
              )}
            </div>
          )}
          {status === 'PENDING' && ticket.assignedChef && (
            <button
              type="button"
              onClick={() => onStart(ticket._id)}
              disabled={busy}
              className="rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? t('kitchen.updating') : t('kitchen.startPreparation')}
            </button>
          )}
          {status === 'PREPARING' && (
            <button
              type="button"
              onClick={() => onReady(ticket._id)}
              disabled={busy}
              className="rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? t('kitchen.updating') : t('kitchen.markReady')}
            </button>
          )}
          {canReassign &&
            ticket.assignedChef &&
            ['PENDING', 'PREPARING'].includes(status) && (
              <button
                type="button"
                onClick={() => onReassign(ticket)}
                disabled={busy}
                className="rounded-control border border-brand/30 px-3 py-2 text-sm font-semibold text-brand hover:bg-brand-soft disabled:opacity-60"
              >
                {t('kitchen.reassign')}
              </button>
            )}
          {canCancel && (
            <button
              type="button"
              onClick={() => onCancel(ticket)}
              disabled={busy}
              className="rounded-control border border-danger/30 px-3 py-2.5 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
            >
              {t('kitchen.cancelOrder')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function KitchenPage() {
  const { t } = useTranslation();
  const permissions = useSelector(selectPermissions);
  const role = useSelector(selectCurrentRole);
  const canCancelPreparing =
    role?.name === 'SUPER_ADMIN' || permissions.includes('restaurant:manage');
  const canReassign =
    role?.name === 'SUPER_ADMIN' ||
    permissions.includes('kitchen:kots:reassign');
  const { data, isLoading, isFetching, isError, refetch } =
    useListKitchenTicketsQuery(undefined, { pollingInterval: 10000 });
  const { data: chefData } = useListKitchenChefsQuery(undefined, {
    skip: !canReassign,
  });
  const [accept] = useAcceptKitchenTicketMutation();
  const [start] = useStartKitchenTicketMutation();
  const [ready] = useMarkKitchenReadyMutation();
  const [cancel] = useCancelKitchenTicketMutation();
  const [reassign] = useReassignKitchenTicketMutation();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [assignmentTarget, setAssignmentTarget] = useState(null);
  const [chefId, setChefId] = useState('');
  const [reason, setReason] = useState('');
  const tickets = data?.data?.kots || [];
  const chefs = chefData?.data?.chefs || [];

  const query = search.trim().toLowerCase();

  const activeTickets = useMemo(
    () =>
      tickets.filter((ticket) =>
        ['PENDING', 'PREPARING', 'COOKING', 'READY'].includes(
          String(ticket.status || '').toUpperCase(),
        ),
      ),
    [tickets],
  );

  const filtered = useMemo(
    () =>
      activeTickets.filter(
        (ticket) =>
          !query ||
          [
            ticket.kotNumber,
            ticket.foodOrder?.orderNumber,
            ticket.table?.tableNumber,
          ].some((value) =>
            String(value || '')
              .toLowerCase()
              .includes(query),
          ),
      ),
    [activeTickets, query],
  );

  const runAction = async (action, id, success) => {
    setBusyId(id);
    setMessage('');
    setActionError('');
    try {
      await action({ id, idempotencyKey: makeKey() }).unwrap();
      setMessage(success);
      await refetch();
    } catch (error) {
      setActionError(errorMessage(error, t('kitchen.actionError')));
      await refetch();
    } finally {
      setBusyId(null);
    }
  };
  const acceptTicket = async (id, estimatedDurationMinutes) => {
    setBusyId(id);
    setMessage('');
    setActionError('');
    try {
      await accept({ id, estimatedDurationMinutes }).unwrap();
      setMessage(t('kitchen.accepted'));
      await refetch();
    } catch (error) {
      setActionError(errorMessage(error, t('kitchen.conflictError')));
      await refetch();
    } finally {
      setBusyId(null);
    }
  };
  const submitCancellation = async () => {
    if (!cancelTarget || reason.trim().length < 3) return;
    setBusyId(cancelTarget._id);
    setMessage('');
    setActionError('');
    try {
      await cancel({
        id: cancelTarget._id,
        reason: reason.trim(),
        idempotencyKey: makeKey(),
      }).unwrap();
      setMessage(t('kitchen.cancelled'));
      setCancelTarget(null);
      setReason('');
      await refetch();
    } catch (error) {
      setActionError(errorMessage(error, t('kitchen.cancelError')));
      await refetch();
    } finally {
      setBusyId(null);
    }
  };
  const submitReassignment = async () => {
    if (!assignmentTarget || !chefId || reason.trim().length < 3) return;
    setBusyId(assignmentTarget._id);
    setMessage('');
    setActionError('');
    try {
      await reassign({
        id: assignmentTarget._id,
        chefId,
        reason: reason.trim(),
      }).unwrap();
      setMessage(t('kitchen.reassigned'));
      setAssignmentTarget(null);
      setChefId('');
      setReason('');
      await refetch();
    } catch (error) {
      setActionError(errorMessage(error, t('kitchen.reassignError')));
      await refetch();
    } finally {
      setBusyId(null);
    }
  };
  return (
    <section className="space-y-7">
      <header className="flex flex-col gap-5 rounded-card bg-deep-plum p-6 text-white shadow-elevated md:flex-row md:items-end md:justify-between md:p-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-champagne">
            {t('kitchen.eyebrow')}
          </p>
          <h2 className="mt-2 font-heading text-3xl font-bold">
            {t('kitchen.title')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">
            {t('kitchen.description')}
          </p>
        </div>
        <button
          type="button"
          onClick={refetch}
          disabled={isFetching}
          className="inline-flex items-center justify-center gap-2 rounded-control border border-white/25 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-60"
        >
          <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} />
          {isFetching ? t('kitchen.refreshing') : t('kitchen.refresh')}
        </button>
      </header>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block max-w-md flex-1">
          <span className="sr-only">{t('kitchen.search')}</span>
          <Search
            size={17}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('kitchen.searchPlaceholder')}
            className="w-full rounded-control border border-border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        <div className="inline-flex items-center gap-2 text-sm text-text-muted">
          <UtensilsCrossed size={16} className="text-brand" />
          {activeTickets.length} {t('kitchen.activeTickets')}
        </div>
      </div>
      {message && (
        <p
          className="rounded-control border border-success/25 bg-success-soft px-4 py-3 text-sm text-success-dark"
          role="status"
        >
          {message}
        </p>
      )}
      {actionError && (
        <p
          className="rounded-control border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger-dark"
          role="alert"
        >
          {actionError}
        </p>
      )}
      {isError && (
        <div className="rounded-card border border-danger/25 bg-danger-soft p-5">
          <p className="text-sm text-danger-dark">{t('kitchen.loadError')}</p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            {t('common.tryAgain')}
          </button>
        </div>
      )}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {columns.map(([status]) => (
            <div
              key={status}
              className="h-52 animate-pulse rounded-card bg-white"
            />
          ))}
        </div>
      ) : (
        !isError && (
          <div className="grid gap-5 lg:grid-cols-3">
            {columns.map(([status, label]) => {
              const columnTickets = filtered.filter(
                (ticket) => displayStatus(ticket.status) === status,
              );
              return (
                <section
                  key={status}
                  className="min-w-0 rounded-card border border-border bg-surface-muted p-4"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="font-heading text-xl font-bold text-brand">
                        {label}
                      </h3>
                      <p className="mt-1 text-xs text-text-muted">
                        {status === 'PENDING'
                          ? t('kitchen.pendingDescription')
                          : status === 'PREPARING'
                            ? t('kitchen.preparingDescription')
                            : t('kitchen.readyDescription')}
                      </p>
                    </div>
                    <span className="rounded-full bg-brand px-2.5 py-1 text-xs font-bold text-white">
                      {columnTickets.length}
                    </span>
                  </div>
                  <div className="space-y-4">
                    {columnTickets.length === 0 ? (
                      <p className="rounded-control border border-dashed border-border bg-white/60 p-5 text-center text-sm text-text-muted">
                        {query
                          ? t('kitchen.noSearchResults')
                          : t('kitchen.emptyColumn')}
                      </p>
                    ) : (
                      columnTickets.map((ticket) => (
                        <Ticket
                          key={ticket._id}
                          ticket={ticket}
                          onAccept={acceptTicket}
                          onStart={(id) =>
                            runAction(start, id, t('kitchen.started'))
                          }
                          onReady={(id) =>
                            runAction(ready, id, t('kitchen.ready'))
                          }
                          onCancel={setCancelTarget}
                          onReassign={(ticketToAssign) => {
                            setAssignmentTarget(ticketToAssign);
                            setChefId('');
                            setReason('');
                          }}
                          canReassign={canReassign}
                          canCancelPreparing={canCancelPreparing}
                          busy={busyId === ticket._id}
                          workload={
                            tickets.filter((item) =>
                              ['PENDING', 'PREPARING', 'COOKING'].includes(
                                item.status,
                              ),
                            ).length
                          }
                          t={t}
                        />
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )
      )}
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!busyId) {
            setCancelTarget(null);
            setReason('');
          }
        }}
        titleId="cancel-kot-title"
        className="max-w-lg p-6"
      >
        <h2
          id="cancel-kot-title"
          className="font-heading text-2xl font-bold text-brand"
        >
          {t('kitchen.cancelTitle')}
        </h2>
        <p className="mt-3 text-sm leading-6 text-text-secondary">
          {t('kitchen.cancelDescription')}
        </p>
        <label className="mt-5 block">
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('kitchen.cancelReason')}
          </span>
          <textarea
            rows="4"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="w-full rounded-control border border-border px-3 py-2.5 text-sm"
            placeholder={t('kitchen.cancelReasonPlaceholder')}
          />
        </label>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setCancelTarget(null);
              setReason('');
            }}
            disabled={Boolean(busyId)}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary"
          >
            {t('kitchen.close')}
          </button>
          <button
            type="button"
            onClick={submitCancellation}
            disabled={Boolean(busyId) || reason.trim().length < 3}
            className="rounded-control bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busyId ? t('kitchen.cancelling') : t('kitchen.confirmCancel')}
          </button>
        </div>
      </Dialog>
      <Dialog
        open={Boolean(assignmentTarget)}
        onClose={() => {
          if (!busyId) {
            setAssignmentTarget(null);
            setChefId('');
            setReason('');
          }
        }}
        titleId="reassign-kot-title"
        className="max-w-lg p-6"
      >
        <h2
          id="reassign-kot-title"
          className="font-heading text-2xl font-bold text-brand"
        >
          {t('kitchen.reassignTitle')}
        </h2>
        <p className="mt-3 text-sm leading-6 text-text-secondary">
          {t('kitchen.reassignDescription')}
        </p>
        <label className="mt-5 block">
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('kitchen.newChef')}
          </span>
          <select
            value={chefId}
            onChange={(event) => setChefId(event.target.value)}
            className="w-full rounded-control border border-border px-3 py-2.5 text-sm"
          >
            <option value="">{t('kitchen.selectChef')}</option>
            {chefs
              .filter(
                (chef) =>
                  String(chef._id) !==
                  String(assignmentTarget?.assignedChef?._id),
              )
              .map((chef) => (
                <option key={chef._id} value={chef._id}>
                  {chef.firstName} {chef.lastName}
                </option>
              ))}
          </select>
        </label>
        <label className="mt-5 block">
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('kitchen.reassignReason')}
          </span>
          <textarea
            rows="4"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="w-full rounded-control border border-border px-3 py-2.5 text-sm"
            placeholder={t('kitchen.reassignReasonPlaceholder')}
          />
        </label>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setAssignmentTarget(null);
              setChefId('');
              setReason('');
            }}
            disabled={Boolean(busyId)}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary"
          >
            {t('kitchen.close')}
          </button>
          <button
            type="button"
            onClick={submitReassignment}
            disabled={Boolean(busyId) || !chefId || reason.trim().length < 3}
            className="rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busyId ? t('kitchen.updating') : t('kitchen.confirmReassign')}
          </button>
        </div>
      </Dialog>
    </section>
  );
}

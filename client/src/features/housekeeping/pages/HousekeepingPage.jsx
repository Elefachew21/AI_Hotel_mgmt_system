import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  CheckCircle2,
  Eye,
  Hammer,
  Play,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import Dialog from '../../../components/ui/Dialog';
import { useTranslation } from '../../../i18n';
import { selectCurrentUser, selectHasPermission } from '../../auth/authSelectors';
import { useListUsersQuery } from '../../rbac/rbacApi';
import {
  useAssignHousekeepingTaskMutation,
  useCompleteHousekeepingTaskMutation,
  useGetHousekeepingTaskQuery,
  useListHousekeepingTasksQuery,
  useStartHousekeepingTaskMutation,
} from '../housekeepingApi';
import { createIdempotencyKey } from '../../../services/api/idempotency';

const statuses = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const statusClasses = {
  PENDING: 'bg-warning-soft text-warning-dark border-warning/30',
  IN_PROGRESS: 'bg-info-soft text-info-dark border-info/30',
  COMPLETED: 'bg-success-soft text-success-dark border-success/30',
  CANCELLED: 'bg-danger-soft text-danger border-danger/30',
};

function StatusBadge({ status, t }) {
  const labels = {
    PENDING: t('housekeeping.pending'),
    IN_PROGRESS: t('housekeeping.inProgress'),
    COMPLETED: t('housekeeping.completedStatus'),
    CANCELLED: t('housekeeping.cancelled'),
  };
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClasses[status] || 'border-border text-text-muted'}`}
    >
      {labels[status] || status}
    </span>
  );
}

function Details({ id, onClose, t }) {
  const { data, isLoading, isError, refetch } = useGetHousekeepingTaskQuery(id);
  const task = data?.data?.task;
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="housekeeping-details-title"
      className="max-w-xl p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="housekeeping-details-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('housekeeping.details')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {task?.taskNumber || ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('housekeeping.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={18} />
        </button>
      </div>
      {isLoading ? (
        <p className="mt-6 text-sm text-text-muted" role="status">
          {t('housekeeping.loading')}
        </p>
      ) : isError || !task ? (
        <div className="mt-6">
          <p className="text-sm text-danger" role="alert">
            {t('housekeeping.error')}
          </p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            {t('housekeeping.retryDetail')}
          </button>
        </div>
      ) : (
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase text-text-muted">
              {t('housekeeping.room')}
            </dt>
            <dd className="mt-1 font-semibold text-text">
              {task.room?.roomNumber || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-text-muted">
              {t('housekeeping.status')}
            </dt>
            <dd className="mt-1">
              <StatusBadge status={task.status} t={t} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-text-muted">
              {t('housekeeping.assignee')}
            </dt>
            <dd className="mt-1 text-text-secondary">
              {task.assignedStaff
                ? `${task.assignedStaff.firstName} ${task.assignedStaff.lastName}`
                : t('housekeeping.noAssignee')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-text-muted">
              {t('housekeeping.reason')}
            </dt>
            <dd className="mt-1 text-text-secondary">
              {task.reason === 'CHECKOUT'
                ? t('housekeeping.checkout')
                : task.reason}
            </dd>
          </div>
        </dl>
      )}
    </Dialog>
  );
}

export default function HousekeepingPage() {
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [retryAction, setRetryAction] = useState(null);
  const operationKeys = useRef(new Map());
  const currentUser = useSelector(selectCurrentUser);
  const canManage = useSelector(selectHasPermission('housekeeping:read-all'));
  const canStart = useSelector(selectHasPermission('housekeeping:start'));
  const canComplete = useSelector(selectHasPermission('housekeeping:complete'));
  const { data, isLoading, isFetching, isError, refetch } =
    useListHousekeepingTasksQuery({ page, limit: 25, search, status });
  const { data: staffData } = useListUsersQuery(
    { page: 1, limit: 100, role: 'HOUSEKEEPER', status: 'ACTIVE' },
    { skip: !canManage },
  );
  const [assignTask, { isLoading: assigning }] =
    useAssignHousekeepingTaskMutation();
  const [startTask, { isLoading: starting }] =
    useStartHousekeepingTaskMutation();
  const [completeTask, { isLoading: completing }] =
    useCompleteHousekeepingTaskMutation();
  const tasks = data?.data?.tasks || [];
  const pagination = data?.data?.pagination;
  const staff = staffData?.data?.users || [];
  const busy = assigning || starting || completing;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  const run = async (operation, success, operationId = null) => {
    setErrorMessage('');
    setRetryAction(null);
    try {
      await operation().unwrap();
      setFeedback(success);
      refetch();
      if (operationId) operationKeys.current.delete(operationId);
    } catch {
      setErrorMessage(t('housekeeping.actionError'));
      if (operationId) setRetryAction(() => operation);
    }
  };
  const runTaskAction = (task, action, success) => {
    const operationId = `${action}:${task._id}`;
    if (!operationKeys.current.has(operationId)) {
      operationKeys.current.set(operationId, createIdempotencyKey(`housekeeping-${action}`));
    }
    return run(
      () => action === 'start'
        ? startTask({ id: task._id, idempotencyKey: operationKeys.current.get(operationId) })
        : completeTask({ id: task._id, idempotencyKey: operationKeys.current.get(operationId) }),
      success,
      operationId,
    );
  };
  const assign = (task, value) =>
    run(
      () => assignTask({ id: task._id, housekeeperId: value || null }),
      t('housekeeping.assignmentSaved'),
    );
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
            {t('staff.workspace')}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-brand">
            {t('housekeeping.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            {t('housekeeping.description')}
          </p>
        </div>
        <Hammer className="text-brand" size={30} aria-hidden="true" />
      </section>
      {(feedback || errorMessage) && (
        <div
          className={`flex items-center justify-between rounded-control border px-4 py-3 text-sm ${errorMessage ? 'border-danger/25 bg-danger-soft text-danger' : 'border-success/25 bg-success-soft text-success-dark'}`}
          role={errorMessage ? 'alert' : 'status'}
        >
          <span>{errorMessage || feedback}</span>
          {errorMessage && retryAction && <button type="button" onClick={retryAction} className="font-semibold underline underline-offset-2">{t('housekeeping.retry')}</button>}
          <button
            type="button"
            onClick={() => {
              setFeedback('');
              setErrorMessage('');
            }}
            aria-label={t('housekeeping.close')}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <section className="rounded-card border border-border bg-white p-4 shadow-card">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('housekeeping.search')}
            </span>
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                size={17}
              />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={t('housekeeping.searchPlaceholder')}
                className="w-full rounded-control border border-border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </span>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('housekeeping.status')}
            </span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="">{t('housekeeping.allStatuses')}</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {value === 'PENDING'
                    ? t('housekeeping.pending')
                    : value === 'IN_PROGRESS'
                      ? t('housekeeping.inProgress')
                      : value === 'COMPLETED'
                        ? t('housekeeping.completedStatus')
                        : t('housekeeping.cancelled')}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      <section
        className="overflow-hidden rounded-card border border-border bg-white shadow-card"
        aria-live="polite"
      >
        {isLoading || isFetching ? (
          <p className="p-8 text-center text-sm text-text-muted" role="status">
            {t('housekeeping.loading')}
          </p>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="text-sm text-danger">{t('housekeeping.error')}</p>
            <button
              type="button"
              onClick={refetch}
              className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
            >
              {t('housekeeping.retry')}
            </button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-10 text-center">
            <CheckCircle2 className="mx-auto text-brand" size={28} />
            <h2 className="mt-3 font-heading text-lg font-semibold text-text">
              {t('housekeeping.noTasks')}
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              {t('housekeeping.noTasksText')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-brand-soft/40 text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-5 py-3">{t('housekeeping.task')}</th>
                  <th className="px-5 py-3">{t('housekeeping.room')}</th>
                  <th className="px-5 py-3">{t('housekeeping.status')}</th>
                  <th className="px-5 py-3">{t('housekeeping.assignee')}</th>
                  <th className="px-5 py-3">{t('housekeeping.task')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tasks.map((task) => (
                  <tr key={task._id}>
                    <td className="px-5 py-4 font-semibold text-text">
                      {task.taskNumber}
                    </td>
                    <td className="px-5 py-4 text-text-secondary">
                      {task.room?.roomNumber || '—'}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={task.status} t={t} />
                    </td>
                    <td className="px-5 py-4">
                      {canManage ? (
                        <select
                          value={task.assignedStaff?._id || ''}
                          onChange={(event) => assign(task, event.target.value)}
                          disabled={busy}
                          aria-label={`${t('housekeeping.assignee')} ${task.taskNumber}`}
                          className="rounded-control border border-border bg-white px-2 py-1.5 text-sm"
                        >
                          <option value="">
                            {t('housekeeping.noAssignee')}
                          </option>
                          {staff.map((person) => (
                            <option key={person._id} value={person._id}>
                              {person.firstName} {person.lastName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-text-secondary">
                          {task.assignedStaff
                            ? `${task.assignedStaff.firstName} ${task.assignedStaff.lastName}`
                            : t('housekeeping.noAssignee')}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1">
                        {(() => {
                          const assignedId = task.assignedStaff?._id || task.assignedStaff;
                          const currentUserId = currentUser?._id || currentUser?.id;
                          const canExecute = assignedId && (canManage || String(assignedId) === String(currentUserId));
                          return <>
                        <button
                          type="button"
                          onClick={() => setDetailId(task._id)}
                          className="rounded-control p-2 text-brand hover:bg-brand-soft"
                          aria-label={`${t('housekeeping.view')} ${task.taskNumber}`}
                        >
                          <Eye size={16} />
                        </button>
                        {task.status === 'PENDING' && task.assignedStaff && canStart && canExecute && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runTaskAction(task, 'start', t('housekeeping.started'))}
                            className="rounded-control p-2 text-brand hover:bg-brand-soft disabled:opacity-50"
                            aria-label={`${t('housekeeping.start')} ${task.taskNumber}`}
                          >
                            <Play size={16} />
                          </button>
                        )}
                        {task.status === 'IN_PROGRESS' && task.assignedStaff && canComplete && canExecute && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runTaskAction(task, 'complete', t('housekeeping.completed'))}
                              className="rounded-control p-2 text-brand hover:bg-brand-soft disabled:opacity-50"
                              aria-label={`${t('housekeeping.complete')} ${task.taskNumber}`}
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          )}
                        </>;
                        })()}
                        <UserRound
                          className="ml-1 text-text-muted"
                          size={16}
                          aria-hidden="true"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
            <p className="text-sm text-text-muted">
              {t('housekeeping.page', {
                current: pagination.currentPage,
                total: pagination.totalPages || 1,
              })}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!pagination.hasPreviousPage}
                onClick={() => setPage((value) => value - 1)}
                className="rounded-control border border-border px-3 py-2 text-sm text-brand disabled:opacity-40"
              >
                {t('housekeeping.previous')}
              </button>
              <button
                type="button"
                disabled={!pagination.hasNextPage}
                onClick={() => setPage((value) => value + 1)}
                className="rounded-control border border-border px-3 py-2 text-sm text-brand disabled:opacity-40"
              >
                {t('housekeeping.next')}
              </button>
            </div>
          </div>
        )}
      </section>
      {detailId && (
        <Details id={detailId} onClose={() => setDetailId(null)} t={t} />
      )}
    </div>
  );
}

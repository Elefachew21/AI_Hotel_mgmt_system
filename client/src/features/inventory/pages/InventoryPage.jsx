import { useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Package,
  Plus,
  Search,
  X,
} from 'lucide-react';
import Dialog from '../../../components/ui/Dialog';
import { useTranslation } from '../../../i18n';
import { selectHasPermission } from '../../auth/authSelectors';
import {
  useCreateInventoryItemMutation,
  useGetInventoryItemQuery,
  useIssueInventoryStockMutation,
  useListInventoryItemsQuery,
  useListInventoryMovementsQuery,
  useListInventorySuppliersQuery,
  useReceiveInventoryStockMutation,
  useAdjustInventoryStockMutation,
  useUpdateInventoryItemMutation,
} from '../inventoryApi';

const units = [
  'UNIT',
  'BOX',
  'PACK',
  'KG',
  'G',
  'LITER',
  'ML',
  'PIECE',
  'DOZEN',
  'SLICE',
  'TEASPOON',
  'TABLESPOON',
  'CUP',
];
const errorText = (error, fallback) =>
  error?.data?.message ||
  error?.data?.error?.message ||
  error?.data?.errors?.[0] ||
  fallback;
const operationKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const numericValue = (value, fallback = '') => {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object')
    return value.$numberDecimal ?? value.$numberLong ?? value.value ?? fallback;
  return value;
};

function ItemForm({ item, onClose, onDone, t }) {
  const [values, setValues] = useState({
    name: item?.name || '',
    sku: item?.sku || '',
    category: item?.category || '',
    description: item?.description || '',
    unit: item?.unit || 'UNIT',
    quantityOnHand: item?.quantityOnHand?.toString?.() || '0',
    reorderLevel: item?.reorderLevel?.toString?.() || '',
    densityGramsPerMl: item?.densityGramsPerMl?.toString?.() || '',
  });
  const [message, setMessage] = useState('');
  const attemptRef = useRef({ key: null, payload: null });
  const [create, createState] = useCreateInventoryItemMutation();
  const [update, updateState] = useUpdateInventoryItemMutation();
  const saving = createState.isLoading || updateState.isLoading;
  const set = (key, value) =>
    setValues((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (
      !values.name.trim() ||
      !values.sku.trim() ||
      !values.category.trim() ||
      !values.reorderLevel ||
      (!item && values.quantityOnHand === '')
    )
      return setMessage(t('inventory.required'));
    const body = {
      ...values,
      name: values.name.trim(),
      sku: values.sku.trim(),
      category: values.category.trim(),
      description: values.description.trim() || null,
    };
    const payload = JSON.stringify(
      item ? { ...body, id: item._id, isActive: item.isActive } : body,
    );
    if (attemptRef.current.payload !== payload)
      attemptRef.current = { key: operationKey(), payload };
    try {
      if (item)
        await update({
          id: item._id,
          idempotencyKey: attemptRef.current.key,
          ...body,
          isActive: item.isActive,
        }).unwrap();
      else
        await create({ body, idempotencyKey: attemptRef.current.key }).unwrap();
      attemptRef.current = { key: null, payload: null };
      onDone();
    } catch (error) {
      setMessage(errorText(error, t('inventory.actionError')));
    }
  };
  return (
    <Dialog
      open
      onClose={() => !saving && onClose()}
      titleId="inventory-item-form-title"
      className="max-w-2xl p-6"
      closeOnBackdrop={!saving}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="inventory-item-form-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t(item ? 'inventory.editTitle' : 'inventory.createTitle')}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t('inventory.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={18} />
        </button>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.nameLabel')}
            </span>
            <input
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.skuLabel')}
            </span>
            <input
              value={values.sku}
              onChange={(e) => set('sku', e.target.value)}
              disabled={saving || Boolean(item)}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.categoryLabel')}
            </span>
            <input
              value={values.category}
              onChange={(e) => set('category', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.unitLabel')}
            </span>
            <select
              value={values.unit}
              onChange={(e) => set('unit', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </label>
          {!item && (
            <label>
              <span className="mb-1 block text-sm font-semibold text-text">
                {t('inventory.quantityLabel')}
              </span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={values.quantityOnHand}
                onChange={(e) => set('quantityOnHand', e.target.value)}
                disabled={saving}
                className="w-full rounded-control border border-border px-3 py-2.5"
              />
            </label>
          )}
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.reorderLabel')}
            </span>
            <input
              type="number"
              min="0"
              step="0.001"
              value={values.reorderLevel}
              onChange={(e) => set('reorderLevel', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              Density (g/ml, required for mass-volume recipes)
            </span>
            <input
              type="number"
              min="0"
              step="0.000001"
              value={values.densityGramsPerMl}
              onChange={(e) => set('densityGramsPerMl', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
        </div>
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('inventory.description')}
          </span>
          <textarea
            rows="3"
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
        </label>
        {message && (
          <p className="text-sm text-[red]" role="alert">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-3 border-t border-border pt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold"
          >
            {t('inventory.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? t('inventory.saving') : t('inventory.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function OperationDialog({ item, type, onClose, onDone, t }) {
  const [values, setValues] = useState({
    quantity: '',
    expectedQuantity: String(numericValue(item.quantityOnHand, '0')),
    quantityAfter: String(numericValue(item.quantityOnHand, '0')),
    supplier: '',
    department: '',
    reason: '',
    reference: '',
    operationReference: operationKey(),
  });
  const [message, setMessage] = useState('');
  const attemptRef = useRef({ key: null, payload: null });
  const [receive, receiveState] = useReceiveInventoryStockMutation();
  const [issue, issueState] = useIssueInventoryStockMutation();
  const [adjust, adjustState] = useAdjustInventoryStockMutation();
  const { data } = useListInventorySuppliersQuery(undefined, {
    skip: type !== 'RECEIPT',
  });
  const suppliers = data?.data?.suppliers || [];
  const saving =
    receiveState.isLoading || issueState.isLoading || adjustState.isLoading;
  const set = (key, value) =>
    setValues((current) => ({ ...current, [key]: value }));
  const title =
    type === 'RECEIPT'
      ? 'inventory.receiveType'
      : type === 'ISSUE'
        ? 'inventory.issueType'
        : 'inventory.adjustType';
  const submit = async (event) => {
    event.preventDefault();
    if (
      type === 'ADJUSTMENT'
        ? !values.expectedQuantity ||
          !values.quantityAfter ||
          !values.reason.trim()
        : !values.quantity ||
          (type === 'ISSUE' &&
            (!values.department.trim() || !values.reason.trim()))
    )
      return setMessage(
        t(
          type === 'ADJUSTMENT'
            ? 'inventory.invalidAdjustment'
            : 'inventory.invalidQuantity',
        ),
      );
    const body =
      type === 'RECEIPT'
        ? {
            quantity: values.quantity,
            supplier: values.supplier || null,
            reason: values.reason.trim() || null,
            reference: values.reference.trim() || null,
            operationReference: values.operationReference.trim(),
          }
        : type === 'ISSUE'
          ? {
              quantity: values.quantity,
              department: values.department.trim(),
              reason: values.reason.trim(),
              reference: values.reference.trim() || null,
              operationReference: values.operationReference.trim(),
            }
          : {
              expectedQuantity: values.expectedQuantity,
              quantityAfter: values.quantityAfter,
              reason: values.reason.trim(),
              reference: values.reference.trim() || null,
              operationReference: values.operationReference.trim(),
            };
    const payload = JSON.stringify(body);
    if (attemptRef.current.payload !== payload)
      attemptRef.current = { key: operationKey(), payload };
    try {
      if (type === 'RECEIPT')
        await receive({
          id: item._id,
          idempotencyKey: attemptRef.current.key,
          ...body,
        }).unwrap();
      if (type === 'ISSUE')
        await issue({
          id: item._id,
          idempotencyKey: attemptRef.current.key,
          ...body,
        }).unwrap();
      if (type === 'ADJUSTMENT')
        await adjust({
          id: item._id,
          idempotencyKey: attemptRef.current.key,
          ...body,
        }).unwrap();
      onDone();
    } catch (error) {
      setMessage(errorText(error, t('inventory.actionError')));
    }
  };
  return (
    <Dialog
      open
      onClose={() => !saving && onClose()}
      titleId="inventory-operation-title"
      className="max-w-xl p-6"
      closeOnBackdrop={!saving}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="inventory-operation-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('inventory.operationTitle', { type: t(title) })}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {item.name} ({item.sku})
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t('inventory.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={18} />
        </button>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {type === 'ADJUSTMENT' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-sm font-semibold text-text">
                {t('inventory.expectedQuantity')}
              </span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={values.expectedQuantity}
                onChange={(e) => set('expectedQuantity', e.target.value)}
                disabled={saving}
                className="w-full rounded-control border border-border px-3 py-2.5"
              />
            </label>
            <label>
              <span className="mb-1 block text-sm font-semibold text-text">
                {t('inventory.quantityAfter')}
              </span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={values.quantityAfter}
                onChange={(e) => set('quantityAfter', e.target.value)}
                disabled={saving}
                className="w-full rounded-control border border-border px-3 py-2.5"
              />
            </label>
          </div>
        ) : (
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.quantity')}
            </span>
            <input
              type="number"
              min="0.001"
              step="0.001"
              value={values.quantity}
              onChange={(e) => set('quantity', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
        )}
        {type === 'RECEIPT' && (
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.supplier')}
            </span>
            <select
              value={values.supplier}
              onChange={(e) => set('supplier', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">{t('inventory.noSupplier')}</option>
              {suppliers.map((supplier) => (
                <option key={supplier._id} value={supplier._id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {type === 'ISSUE' && (
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.department')}
            </span>
            <input
              value={values.department}
              onChange={(e) => set('department', e.target.value)}
              disabled={saving}
              className="w-full rounded-control border border-border px-3 py-2.5"
            />
          </label>
        )}
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('inventory.reason')}
          </span>
          <input
            value={values.reason}
            onChange={(e) => set('reason', e.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('inventory.reference')}
          </span>
          <input
            value={values.reference}
            onChange={(e) => set('reference', e.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold text-text">
            {t('inventory.operationReference')}
          </span>
          <input
            value={values.operationReference}
            onChange={(e) => set('operationReference', e.target.value)}
            disabled={saving}
            className="w-full rounded-control border border-border px-3 py-2.5"
          />
          <span className="mt-1 block text-xs text-text-muted">
            {t('inventory.operationReferenceHelp')}
          </span>
        </label>
        {message && (
          <p className="text-sm text-danger" role="alert">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-3 border-t border-border pt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold"
          >
            {t('inventory.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? t('inventory.submitting') : t('inventory.submit')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DetailsDialog({ id, onClose, t }) {
  const { data, isLoading, isError, refetch } = useGetInventoryItemQuery(id);
  const { data: movementData } = useListInventoryMovementsQuery({
    itemId: id,
    limit: 10,
  });
  const item = data?.data?.item;
  const movements = movementData?.data?.movements || [];
  return (
    <Dialog
      open
      onClose={onClose}
      titleId="inventory-details-title"
      className="max-w-2xl p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="inventory-details-title"
            className="font-heading text-2xl font-bold text-brand"
          >
            {t('inventory.details')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">{item?.sku || ''}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('inventory.close')}
          className="rounded-control p-2 text-text-muted hover:bg-brand-soft"
        >
          <X size={18} />
        </button>
      </div>
      {isLoading ? (
        <p className="mt-6 text-sm text-text-muted">{t('inventory.loading')}</p>
      ) : isError || !item ? (
        <div className="mt-6">
          <p className="text-sm text-danger">{t('inventory.error')}</p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            {t('inventory.retry')}
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('inventory.name')}
              </dt>
              <dd className="mt-1 text-text">{item.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('inventory.quantity')}
              </dt>
              <dd className="mt-1 text-text">
                {item.quantityOnHand?.toString?.()} {item.unit}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('inventory.category')}
              </dt>
              <dd className="mt-1 text-text-secondary">{item.category}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-text-muted">
                {t('inventory.reorder')}
              </dt>
              <dd className="mt-1 text-text-secondary">
                {item.reorderLevel?.toString?.()}
              </dd>
            </div>
          </dl>
          <h3 className="mt-7 font-heading text-lg font-semibold text-text">
            {t('inventory.movementHistory')}
          </h3>
          {movements.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-text-muted">
                  <tr>
                    <th className="px-2 py-2">{t('inventory.actions')}</th>
                    <th className="px-2 py-2">{t('inventory.quantity')}</th>
                    <th className="px-2 py-2">{t('inventory.reason')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {movements.map((movement) => (
                    <tr key={movement._id}>
                      <td className="px-2 py-2">{movement.movementType}</td>
                      <td className="px-2 py-2">
                        {movement.quantityAfter?.toString?.()}
                      </td>
                      <td className="px-2 py-2 text-text-secondary">
                        {movement.reason || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-text-muted">
              {t('inventory.noMovements')}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

export default function InventoryPage() {
  const { t } = useTranslation();
  const canCreate = useSelector(selectHasPermission('inventory:items:create'));
  const canUpdate = useSelector(selectHasPermission('inventory:items:update'));
  const canReceive = useSelector(selectHasPermission('inventory:receive'));
  const canIssue = useSelector(selectHasPermission('inventory:issue'));
  const canAdjust = useSelector(selectHasPermission('inventory:adjust'));
  const canMovements = useSelector(
    selectHasPermission('inventory:movements:read'),
  );
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [isActive, setIsActive] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [operation, setOperation] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const query = useListInventoryItemsQuery({
    page,
    limit: 20,
    search,
    category,
    isActive,
    lowStock: lowStock ? 'true' : '',
  });
  const lowQuery = useListInventoryItemsQuery({
    page: 1,
    limit: 1,
    lowStock: 'true',
  });
  const items = query.data?.data?.items || [];
  const pagination = query.data?.data?.pagination;
  const lowCount = lowQuery.data?.data?.pagination?.total || 0;
  const categories = useMemo(
    () =>
      [
        ...new Set(
          (query.data?.data?.items || [])
            .map((item) => item.category)
            .filter(Boolean),
        ),
      ].sort(),
    [query.data],
  );
  const done = (message) => {
    setForm(null);
    setOperation(null);
    setFeedback(message);
    setFailed(false);
    query.refetch();
  };
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
            {t('inventory.eyebrow')}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-brand">
            {t('inventory.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            {t('inventory.description')}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setForm({ type: 'create' })}
            className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus size={17} />
            {t('inventory.create')}
          </button>
        )}
      </section>
      {(feedback || failed) && (
        <div
          className={`flex items-center justify-between rounded-control border px-4 py-3 text-sm ${failed ? 'border-danger/25 bg-danger-soft text-danger' : 'border-success/25 bg-success-soft text-success-dark'}`}
          role={failed ? 'alert' : 'status'}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => {
              setFeedback('');
              setFailed(false);
            }}
            aria-label={t('inventory.close')}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <section className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-card border border-border bg-white p-5 shadow-card">
          <Package className="text-brand" size={21} />
          <p className="mt-4 text-sm font-semibold text-text-secondary">
            {t('inventory.totalItems')}
          </p>
          <p className="mt-1 font-heading text-3xl font-bold text-brand">
            {pagination?.total || 0}
          </p>
        </article>
        <article className="rounded-card border border-border bg-white p-5 shadow-card">
          <Package className="text-warning-dark" size={21} />
          <p className="mt-4 text-sm font-semibold text-text-secondary">
            {t('inventory.lowStockCount')}
          </p>
          <p className="mt-1 font-heading text-3xl font-bold text-brand">
            {lowCount}
          </p>
        </article>
      </section>
      <section className="rounded-card border border-border bg-white p-4 shadow-card">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.search')}
            </span>
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                size={17}
              />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-control border border-border py-2.5 pl-10 pr-3"
              />
            </span>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.category')}
            </span>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">{t('inventory.allCategories')}</option>
              {categories.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold text-text">
              {t('inventory.status')}
            </span>
            <select
              value={isActive}
              onChange={(e) => {
                setIsActive(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-control border border-border bg-white px-3 py-2.5"
            >
              <option value="">{t('inventory.allStatuses')}</option>
              <option value="true">{t('inventory.active')}</option>
              <option value="false">{t('inventory.inactive')}</option>
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2">
            <input
              type="checkbox"
              checked={lowStock}
              onChange={(e) => {
                setLowStock(e.target.checked);
                setPage(1);
              }}
            />
            <span className="text-sm font-semibold text-text">
              {t('inventory.lowStock')}
            </span>
          </label>
        </div>
      </section>
      <section
        className="overflow-hidden rounded-card border border-border bg-white shadow-card"
        aria-live="polite"
      >
        {query.isLoading || query.isFetching ? (
          <p className="p-8 text-center text-sm text-text-muted">
            {t('inventory.loading')}
          </p>
        ) : query.isError ? (
          <div className="p-8 text-center">
            <p className="text-sm text-danger">{t('inventory.error')}</p>
            <button
              type="button"
              onClick={query.refetch}
              className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white"
            >
              {t('inventory.retry')}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <Package className="mx-auto text-brand" size={30} />
            <h2 className="mt-3 font-heading text-lg font-semibold text-text">
              {t('inventory.empty')}
            </h2>
            <p className="mt-2 text-sm text-text-secondary">
              {t('inventory.emptyText')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-brand-soft/40 text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-5 py-3">{t('inventory.name')}</th>
                  <th className="px-5 py-3">{t('inventory.sku')}</th>
                  <th className="px-5 py-3">{t('inventory.category')}</th>
                  <th className="px-5 py-3">{t('inventory.quantity')}</th>
                  <th className="px-5 py-3">{t('inventory.reorder')}</th>
                  <th className="px-5 py-3">{t('inventory.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr key={item._id}>
                    <td className="px-5 py-4 font-semibold text-text">
                      {item.name}
                    </td>
                    <td className="px-5 py-4 text-text-secondary">
                      {item.sku}
                    </td>
                    <td className="px-5 py-4 text-text-secondary">
                      {item.category}
                    </td>
                    <td
                      className={`px-5 py-4 font-semibold ${item.lowStockActive ? 'text-warning-dark' : 'text-text'}`}
                    >
                      {item.quantityOnHand?.toString?.()} {item.unit}
                    </td>
                    <td className="px-5 py-4 text-text-secondary">
                      {item.reorderLevel?.toString?.()}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailId(item._id)}
                          className="rounded-control p-2 text-brand hover:bg-brand-soft"
                          aria-label={`${t('inventory.view')} ${item.name}`}
                        >
                          <Eye size={17} />
                        </button>
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => setForm({ type: 'edit', item })}
                            className="rounded-control border border-border px-2 py-1 text-xs font-semibold text-brand"
                          >
                            {t('inventory.edit')}
                          </button>
                        )}
                        {canReceive && (
                          <button
                            type="button"
                            onClick={() =>
                              setOperation({ item, type: 'RECEIPT' })
                            }
                            className="rounded-control border border-border px-2 py-1 text-xs font-semibold text-brand"
                          >
                            {t('inventory.receive')}
                          </button>
                        )}
                        {canIssue && (
                          <button
                            type="button"
                            onClick={() =>
                              setOperation({ item, type: 'ISSUE' })
                            }
                            className="rounded-control border border-border px-2 py-1 text-xs font-semibold text-brand"
                          >
                            {t('inventory.issue')}
                          </button>
                        )}
                        {canAdjust && (
                          <button
                            type="button"
                            onClick={() =>
                              setOperation({ item, type: 'ADJUSTMENT' })
                            }
                            className="rounded-control border border-border px-2 py-1 text-xs font-semibold text-brand"
                          >
                            {t('inventory.adjust')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-border px-5 py-4">
          <p className="text-sm text-text-muted">
            {pagination
              ? t('inventory.page', {
                  current: pagination.page,
                  total: pagination.pages || 1,
                })
              : ''}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination || pagination.page <= 1}
              onClick={() => setPage((value) => value - 1)}
              className="rounded-control border border-border p-2 text-brand disabled:opacity-40"
              aria-label={t('inventory.previous')}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              disabled={!pagination || pagination.page >= pagination.pages}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-control border border-border p-2 text-brand disabled:opacity-40"
              aria-label={t('inventory.next')}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </section>
      {form && (
        <ItemForm
          item={form.item}
          onClose={() => setForm(null)}
          onDone={() => done(t('inventory.saveSuccess'))}
          t={t}
        />
      )}
      {operation && (
        <OperationDialog
          item={operation.item}
          type={operation.type}
          onClose={() => setOperation(null)}
          onDone={() => done(t('inventory.operationSuccess'))}
          t={t}
        />
      )}
      {detailId && canMovements && (
        <DetailsDialog id={detailId} onClose={() => setDetailId(null)} t={t} />
      )}
    </div>
  );
}

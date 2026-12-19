import { useState } from 'react'
import { Edit3, Plus, X } from 'lucide-react'
import PermissionGate from '../../auth/PermissionGate'
import { selectHasPermission } from '../../auth/authSelectors'
import { useSelector } from 'react-redux'
import { useTranslation } from '../../../i18n'
import { useCreateBedTypeMutation, useListBedTypesQuery, useUpdateBedTypeMutation, useUpdateBedTypeStatusMutation } from '../roomsApi'

const EMPTY_VALUES = { name: '', code: '', description: '' }

export default function BedTypesPage() {
  const { t } = useTranslation()
  const canView = useSelector(selectHasPermission('bed-types:read'))
  const { data, isLoading, isError } = useListBedTypesQuery({ includeInactive: true }, { skip: !canView })
  const [createBedType, { isLoading: isCreating }] = useCreateBedTypeMutation()
  const [updateBedType, { isLoading: isUpdating }] = useUpdateBedTypeMutation()
  const [updateStatus, { isLoading: isUpdatingStatus }] = useUpdateBedTypeStatusMutation()
  const [editing, setEditing] = useState(null)
  const [values, setValues] = useState(EMPTY_VALUES)
  const [feedback, setFeedback] = useState({ message: '', error: false })
  const bedTypes = data?.data?.bedTypes || []
  const isSaving = isCreating || isUpdating || isUpdatingStatus
  const showFeedback = (message, error = false) => setFeedback({ message, error })
  const openCreate = () => { setEditing(null); setValues(EMPTY_VALUES); setFeedback({ message: '', error: false }) }
  const openEdit = (bedType) => { setEditing(bedType); setValues({ name: bedType.name, code: bedType.code, description: bedType.description || '' }); setFeedback({ message: '', error: false }) }
  const submit = async (event) => {
    event.preventDefault()
    if (values.name.trim().length < 2 || !/^[A-Za-z][A-Za-z0-9_]*$/.test(values.code.trim())) return showFeedback(t('bedTypes.formValidation'), true)
    try {
      const body = { name: values.name.trim(), code: values.code.trim().toUpperCase(), description: values.description.trim() }
      if (editing) { await updateBedType({ id: editing._id, ...body }).unwrap(); showFeedback(t('bedTypes.updated')) } else { await createBedType(body).unwrap(); showFeedback(t('bedTypes.created')) }
      setEditing(null); setValues(EMPTY_VALUES)
    } catch (requestError) { showFeedback(requestError?.status === 409 ? t('bedTypes.duplicateCode') : requestError?.data?.message || t('bedTypes.saveError'), true) }
  }
  const toggle = async (bedType) => {
    try { await updateStatus({ id: bedType._id, isActive: !bedType.isActive }).unwrap(); showFeedback(bedType.isActive ? t('bedTypes.deactivated') : t('bedTypes.activated')) }
    catch (requestError) { showFeedback(requestError?.data?.message || t('bedTypes.statusError'), true) }
  }
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('bedTypes.eyebrow')}</p><h1 className="mt-2 font-heading text-3xl font-bold text-brand">{t('bedTypes.title')}</h1><p className="mt-2 max-w-2xl text-sm text-text-secondary">{t('bedTypes.description')}</p></div><PermissionGate permission="bed-types:create"><button type="button" onClick={openCreate} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} />{t('bedTypes.create')}</button></PermissionGate></div>{feedback.message && <div className={`flex items-center justify-between rounded-control px-4 py-3 text-sm ${feedback.error ? 'bg-danger-soft text-danger-dark' : 'bg-success-soft text-success-dark'}`} role="alert"><span>{feedback.message}</span><button type="button" onClick={() => setFeedback({ message: '', error: false })} aria-label={t('bedTypes.close')}><X size={16} /></button></div>}<PermissionGate permission="bed-types:create" fallback={null}>{!editing && <BedTypeForm t={t} values={values} setValues={setValues} onSubmit={submit} isSaving={isSaving} editing={false} />}</PermissionGate><PermissionGate permission="bed-types:update" fallback={null}>{editing && <BedTypeForm t={t} values={values} setValues={setValues} onSubmit={submit} isSaving={isSaving} editing />}</PermissionGate>{canView ? <section className="overflow-hidden rounded-card border border-border bg-white shadow-card"><div className="border-b border-border px-6 py-4"><h2 className="font-heading text-xl font-semibold text-text">{t('bedTypes.existing')}</h2></div>{isLoading ? <p className="p-6 text-sm text-text-muted">{t('bedTypes.loading')}</p> : isError ? <p className="p-6 text-sm text-danger">{t('bedTypes.loadError')}</p> : bedTypes.length === 0 ? <p className="p-6 text-sm text-text-muted">{t('bedTypes.empty')}</p> : <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="border-b border-border bg-brand-soft/40 text-xs uppercase tracking-wide text-text-muted"><tr><th className="px-6 py-3">{t('bedTypes.name')}</th><th className="px-6 py-3">{t('bedTypes.code')}</th><th className="px-6 py-3">{t('bedTypes.descriptionField')}</th><th className="px-6 py-3">{t('bedTypes.status')}</th><th className="px-6 py-3">{t('bedTypes.actions')}</th></tr></thead><tbody className="divide-y divide-border">{bedTypes.map((bedType) => <tr key={bedType._id}><td className="px-6 py-4 font-semibold text-text">{bedType.name}</td><td className="px-6 py-4 text-text-secondary">{bedType.code}</td><td className="px-6 py-4 text-text-secondary">{bedType.description || '—'}</td><td className="px-6 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${bedType.isActive ? 'bg-success-soft text-success-dark' : 'bg-surface-muted text-text-muted'}`}>{bedType.isActive ? t('bedTypes.active') : t('bedTypes.inactive')}</span></td><td className="px-6 py-4"><PermissionGate permission="bed-types:update"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => openEdit(bedType)} disabled={isSaving} className="inline-flex items-center gap-2 rounded-control border border-border px-3 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"><Edit3 size={15} />{t('bedTypes.edit')}</button><button type="button" onClick={() => toggle(bedType)} disabled={isSaving} className="rounded-control border border-border px-3 py-2 text-xs font-semibold text-brand hover:bg-brand-soft">{bedType.isActive ? t('bedTypes.deactivate') : t('bedTypes.activate')}</button></div></PermissionGate></td></tr>)}</tbody></table></div>}</section> : <section className="rounded-card border border-border bg-white p-6 shadow-card"><p className="text-sm text-text-secondary">{t('bedTypes.createOnlyNotice')}</p></section>}</div>
}

function BedTypeForm({ t, values, setValues, onSubmit, isSaving, editing }) {
  return <form onSubmit={onSubmit} className="rounded-card border border-border bg-white p-6 shadow-card"><h2 className="font-heading text-xl font-semibold text-text">{t(editing ? 'bedTypes.editTitle' : 'bedTypes.createTitle')}</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label={t('bedTypes.name')} value={values.name} onChange={(value) => setValues({ ...values, name: value })} disabled={isSaving} /><Field label={t('bedTypes.code')} value={values.code} onChange={(value) => setValues({ ...values, code: value })} disabled={isSaving} /><label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold text-text">{t('bedTypes.descriptionField')}</span><textarea rows={3} value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} disabled={isSaving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" /></label></div><div className="mt-4 flex justify-end"><button type="submit" disabled={isSaving} className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{isSaving ? t('bedTypes.saving') : t(editing ? 'bedTypes.save' : 'bedTypes.create')}</button></div></form>
}

function Field({ label, value, onChange, disabled }) { return <label><span className="mb-1 block text-sm font-semibold text-text">{label}</span><input value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" /></label> }

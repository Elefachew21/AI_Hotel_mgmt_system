import { useEffect, useMemo, useState } from 'react'
import { Edit3, ImagePlus, Plus, Search, Trash2, UtensilsCrossed, X } from 'lucide-react'
import Dialog from '../../../components/ui/Dialog'
import PermissionGate from '../../auth/PermissionGate'
import { useTranslation } from '../../../i18n'
import { resolveMediaUrl } from '../../../services/api/mediaUrl'
import { useCreateMenuItemMutation, useListMenuItemsQuery, useUpdateMenuItemAvailabilityMutation, useUpdateMenuItemMutation } from '../restaurantApi'

const emptyValues = { name: '', description: '', category: '', price: '' }

function MenuImage({ item, label }) {
  const [failed, setFailed] = useState(false)
  const imageUrl = resolveMediaUrl(item.image?.url || item.image?.variants?.find((variant) => variant.purpose === 'DISPLAY')?.url || item.image?.variants?.[0]?.url || item.imageUrl)
  if (!imageUrl || failed) return <div className="flex aspect-[4/3] items-center justify-center bg-brand-soft text-brand"><UtensilsCrossed size={30} aria-hidden="true" /><span className="sr-only">{label}</span></div>
  return <img src={imageUrl} alt={label} onError={() => setFailed(true)} className="aspect-[4/3] w-full object-cover" loading="lazy" />
}

function MenuForm({ item, onClose, onSubmit, isSaving }) {
  const { t } = useTranslation()
  const [values, setValues] = useState(item ? { name: item.name || '', description: item.description || '', category: item.category || '', price: String(item.price ?? ''), isActive: item.isActive !== false, isAvailable: item.isAvailable !== false } : emptyValues)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [validation, setValidation] = useState('')

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const chooseFile = (event) => {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(selected.type)) return setValidation(t('restaurantMenu.imageTypeError'))
    if (selected.size > 5 * 1024 * 1024) return setValidation(t('restaurantMenu.imageSizeError'))
    setFile(selected)
    setRemoveImage(false)
    setPreview(URL.createObjectURL(selected))
    setValidation('')
  }
  const update = (key, value) => setValues((current) => ({ ...current, [key]: value }))
  const submit = (event) => {
    event.preventDefault()
    if (!values.name.trim() || !values.category.trim() || values.price === '' || Number(values.price) < 0) return setValidation(t('restaurantMenu.required'))
    setValidation('')
    onSubmit({ values: { ...values, name: values.name.trim(), description: values.description.trim(), category: values.category.trim(), price: values.price }, file, removeImage })
  }

  return <form onSubmit={submit} className="p-6">
    <div className="flex items-start justify-between gap-4"><div><h2 id="menu-form-title" className="font-heading text-2xl font-bold text-brand">{item ? t('restaurantMenu.editTitle') : t('restaurantMenu.createTitle')}</h2><p className="mt-1 text-sm text-text-secondary">{t('restaurantMenu.formDescription')}</p></div><button type="button" onClick={onClose} disabled={isSaving} aria-label={t('restaurantMenu.close')} className="rounded-control p-2 text-text-muted hover:bg-brand-soft"><X size={18} /></button></div>
    <div className="mt-6 grid gap-4 sm:grid-cols-2"><Field label={t('restaurantMenu.name')} value={values.name} onChange={(value) => update('name', value)} disabled={isSaving} /><Field label={t('restaurantMenu.category')} value={values.category} onChange={(value) => update('category', value)} disabled={isSaving} /><Field label={t('restaurantMenu.price')} type="number" min="0" step="0.01" value={values.price} onChange={(value) => update('price', value)} disabled={isSaving} /><label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold text-text">{t('restaurantMenu.descriptionLabel')}</span><textarea rows="4" value={values.description} onChange={(event) => update('description', event.target.value)} disabled={isSaving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>{item && <div className="sm:col-span-2 flex flex-wrap gap-5 text-sm"><label className="inline-flex items-center gap-2 font-semibold text-text"><input type="checkbox" checked={values.isActive} onChange={(event) => update('isActive', event.target.checked)} disabled={isSaving} /> Published</label><label className="inline-flex items-center gap-2 font-semibold text-text"><input type="checkbox" checked={values.isAvailable} onChange={(event) => update('isAvailable', event.target.checked)} disabled={isSaving} /> Available for ordering</label></div>}</div>
    <div className="mt-5 rounded-control border border-border p-4"><p className="text-sm font-semibold text-text">{t('restaurantMenu.image')}</p><div className="mt-3 grid gap-4 sm:grid-cols-2"><div className="overflow-hidden rounded-control bg-brand-soft">{preview ? <img src={preview} alt={t('restaurantMenu.preview')} className="aspect-[4/3] w-full object-cover" /> : item && !removeImage ? <MenuImage item={item} label={t('restaurantMenu.currentImage')} /> : <div className="flex aspect-[4/3] items-center justify-center text-sm text-brand">{t('restaurantMenu.noImage')}</div>}</div><div className="flex flex-col justify-center gap-3"><label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-control border border-border px-3 py-2.5 text-sm font-semibold text-brand hover:bg-brand-soft"><ImagePlus size={16} />{item?.image ? t('restaurantMenu.replaceImage') : t('restaurantMenu.uploadImage')}<input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="sr-only" onChange={chooseFile} disabled={isSaving} /></label>{item?.image && !file && <button type="button" onClick={() => { setRemoveImage(true); setPreview(null) }} disabled={isSaving || removeImage} className="inline-flex w-fit items-center gap-2 rounded-control border border-danger/30 px-3 py-2.5 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"><Trash2 size={16} />{t('restaurantMenu.removeImage')}</button>}{removeImage && <p className="text-xs text-danger-dark">{t('restaurantMenu.removeImagePending')}</p>}{preview && <button type="button" onClick={() => { setFile(null); setPreview(null) }} disabled={isSaving} className="w-fit text-sm font-semibold text-text-muted underline">{t('restaurantMenu.clearSelection')}</button>}</div></div></div>
    {validation && <p className="mt-4 text-sm text-danger" role="alert">{validation}</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} disabled={isSaving} className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary">{t('restaurantMenu.cancel')}</button><button type="submit" disabled={isSaving} className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{isSaving ? t('restaurantMenu.saving') : item ? t('restaurantMenu.saveChanges') : t('restaurantMenu.create')}</button></div>
  </form>
}

function Field({ label, value, onChange, type = 'text', min, step, disabled }) { return <label><span className="mb-1 block text-sm font-semibold text-text">{label}</span><input type={type} min={min} step={step} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label> }

export default function RestaurantMenuPage() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useListMenuItemsQuery()
  const [create, { isLoading: isCreating }] = useCreateMenuItemMutation()
  const [update, { isLoading: isUpdating }] = useUpdateMenuItemMutation()
  const [setAvailability, { isLoading: isChangingAvailability }] = useUpdateMenuItemAvailabilityMutation()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(undefined)
  const [feedback, setFeedback] = useState({ message: '', error: false })
  const items = useMemo(() => data?.data?.menuItems || [], [data])
  const filtered = useMemo(() => { const query = search.trim().toLowerCase(); return query ? items.filter((item) => [item.name, item.description, item.category].some((value) => value?.toLowerCase().includes(query))) : items }, [items, search])
  const isSaving = isCreating || isUpdating || isChangingAvailability
  const saveItem = async ({ values, file, removeImage }) => { try { const result = editing ? await update({ id: editing._id, values, file, removeImage }).unwrap() : await create({ values, file }).unwrap(); if (file && !result?.data?.menuItem?.image) throw new Error(t('restaurantMenu.saveError')); setFeedback({ message: editing ? t('restaurantMenu.updated') : t('restaurantMenu.created'), error: false }); setEditing(undefined) } catch (error) { setFeedback({ message: error?.data?.message || error?.error || error?.message || t('restaurantMenu.saveError'), error: true }) } }
  const toggleAvailability = async (item) => { try { await setAvailability({ id: item._id, isAvailable: !item.isAvailable }).unwrap(); setFeedback({ message: t('restaurantMenu.availabilityUpdated'), error: false }) } catch (error) { setFeedback({ message: error?.data?.message || error?.error || t('restaurantMenu.actionError'), error: true }) } }

  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('restaurantMenu.eyebrow')}</p><h1 className="mt-2 font-heading text-3xl font-bold text-brand">{t('restaurantMenu.title')}</h1><p className="mt-2 max-w-2xl text-sm text-text-secondary">{t('restaurantMenu.description')}</p></div><PermissionGate permission="restaurant:manage"><button type="button" onClick={() => setEditing(null)} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"><Plus size={17} />{t('restaurantMenu.create')}</button></PermissionGate></div>{feedback.message && <div className={`flex items-center justify-between rounded-control px-4 py-3 text-sm ${feedback.error ? 'bg-danger-soft text-danger-dark' : 'bg-success-soft text-success-dark'}`} role="alert"><span>{feedback.message}</span><button type="button" onClick={() => setFeedback({ message: '', error: false })} aria-label={t('restaurantMenu.close')}><X size={16} /></button></div>}<section className="rounded-card border border-border bg-white p-5 shadow-card"><label className="block max-w-xl"><span className="mb-1 block text-sm font-semibold text-text">{t('restaurantMenu.search')}</span><span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('restaurantMenu.searchPlaceholder')} className="w-full rounded-control border border-border py-2.5 pl-10 pr-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></span></label></section><section className="overflow-hidden rounded-card border border-border bg-white shadow-card"><div className="border-b border-border px-5 py-4"><h2 className="font-heading text-xl font-semibold text-text">{t('restaurantMenu.listTitle')} <span className="text-sm font-normal text-text-muted">({filtered.length})</span></h2></div>{isLoading ? <p className="p-6 text-sm text-text-muted" role="status">{t('restaurantMenu.loading')}</p> : isError ? <div className="p-6"><p className="text-sm text-danger-dark">{t('restaurantMenu.loadError')}</p><button type="button" onClick={refetch} className="mt-3 rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white">{t('restaurantMenu.retry')}</button></div> : filtered.length === 0 ? <p className="p-6 text-sm text-text-muted">{search ? t('restaurantMenu.noMatches') : t('restaurantMenu.empty')}</p> : <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((item) => <article key={item._id} className="overflow-hidden rounded-card border border-border bg-white shadow-card"><MenuImage item={item} label={t('restaurantMenu.imageAlt', { name: item.name })} /><div className="p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-heading text-lg font-bold text-brand">{item.name}</h3><p className="mt-1 text-xs font-semibold uppercase tracking-wide text-text-muted">{item.category}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.isActive && item.isAvailable ? 'bg-success-soft text-success-dark' : 'bg-surface-muted text-text-muted'}`}>{item.isActive && item.isAvailable ? t('restaurantMenu.available') : t('restaurantMenu.unavailable')}</span></div>{item.description && <p className="mt-3 line-clamp-3 text-sm leading-6 text-text-secondary">{item.description}</p>}<p className="mt-3 text-sm font-semibold text-text">{item.price}</p><div className="mt-4 flex flex-wrap gap-2"><PermissionGate permission="restaurant:manage"><button type="button" onClick={() => setEditing(item)} disabled={isSaving} className="inline-flex items-center gap-1 rounded-control border border-border px-3 py-2 text-xs font-semibold text-brand hover:bg-brand-soft disabled:opacity-60"><Edit3 size={14} />{t('restaurantMenu.edit')}</button><button type="button" onClick={() => toggleAvailability(item)} disabled={isSaving} className="rounded-control border border-border px-3 py-2 text-xs font-semibold text-text-secondary hover:bg-brand-soft disabled:opacity-60">{item.isAvailable ? t('restaurantMenu.markUnavailable') : t('restaurantMenu.markAvailable')}</button></PermissionGate></div></div></article>)}</div>}</section><Dialog open={editing !== undefined} onClose={() => { if (!isSaving) setEditing(undefined) }} titleId="menu-form-title"><MenuForm item={editing} onClose={() => setEditing(undefined)} onSubmit={saveItem} isSaving={isSaving} /></Dialog></div>
}

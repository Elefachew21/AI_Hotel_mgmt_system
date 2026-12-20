import { useEffect, useMemo, useState } from 'react'
import { Edit3, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react'
import Dialog from '../../../components/ui/Dialog'
import { useTranslation } from '../../../i18n'
import { resolveMediaUrl } from '../../../services/api/mediaUrl'
import { useCreateContentMutation, useDeleteContentMutation, useListContentQuery, useUpdateContentMutation } from '../contentApi'

const resources = ['facilities', 'services', 'restaurant', 'gallery']
const initial = { name: '', shortDescription: '', description: '', category: '', cuisine: '', highlights: '', altText: '', openingHours: '', location: '', contact: '', isActive: true, isPublished: false, displayOrder: 0 }
const titleKey = (resource) => resource === 'facilities' ? 'facilities' : resource === 'services' ? 'services' : resource === 'restaurant' ? 'restaurant' : 'gallery'
const formValues = (item) => item ? {
  ...initial,
  ...item,
  isActive: item.isActive ?? initial.isActive,
  isPublished: item.isPublished ?? initial.isPublished,
  displayOrder: item.displayOrder ?? initial.displayOrder,
  highlights: Array.isArray(item.highlights) ? item.highlights.join('\n') : item.highlights || '',
} : initial

function ContentImage({ item, label }) {
  const [failed, setFailed] = useState(false)
  const url = resolveMediaUrl(item.image?.variants?.find((variant) => variant.purpose === 'DISPLAY')?.url || item.image?.variants?.[0]?.url)
  if (!url || failed) return <div className="flex aspect-[4/3] items-center justify-center bg-brand-soft text-sm font-semibold text-brand">{label}</div>
  return <img src={url} alt={label} onError={() => setFailed(true)} className="aspect-[4/3] w-full object-cover" loading="lazy" />
}

function Field({ label, value, onChange, type = 'text', min, disabled }) {
  return <label><span className="mb-1 block text-sm font-semibold text-text">{label}</span><input type={type} min={min} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="w-full rounded-control border border-border px-3 py-2.5 text-sm" /></label>
}

function Form({ resource, item, onClose, onSave, saving }) {
  const { t } = useTranslation()
  const isRestaurant = resource === 'restaurant'
  const isGallery = resource === 'gallery'
  const [values, setValues] = useState(() => formValues(item))
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [error, setError] = useState('')
  const [removeEntry, { isLoading: isDeleting }] = useDeleteContentMutation()
  const key = titleKey(resource)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value }))
  const choose = (event) => {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(selected.type)) return setError(t('content.imageTypeError'))
    if (selected.size > 5 * 1024 * 1024) return setError(t('content.imageSizeError'))
    setFile(selected); setRemoveImage(false); setPreview(URL.createObjectURL(selected)); setError('')
  }
  const submit = (event) => {
    event.preventDefault()
    if (!values.name.trim()) return setError(t('content.required'))
    if (isGallery && !values.altText.trim()) return setError(t('content.altRequired'))
    onSave({ values: { ...values, name: values.name.trim() }, file, removeImage })
  }
  const deleteEntry = async () => { if (!window.confirm(t('content.deleteConfirm'))) return; try { await removeEntry({ resource, id: item._id }).unwrap(); onClose() } catch { setError(t('content.deleteError')) } }
  return <form onSubmit={submit} className="p-6">
    <div className="flex items-start justify-between gap-4"><div><h2 id="content-form-title" className="font-heading text-2xl font-bold text-brand">{item ? t(`content.edit${key}`) : t(`content.create${key}`)}</h2><p className="mt-1 text-sm text-text-secondary">{t('content.formDescription')}</p></div><button type="button" onClick={onClose} disabled={saving} aria-label={t('content.close')} className="rounded-control p-2 text-text-muted hover:bg-brand-soft"><X size={18} /></button></div>
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <Field label={t('content.name')} value={values.name} onChange={(value) => update('name', value)} disabled={saving} />
      {isRestaurant && <Field label={t('content.shortDescription')} value={values.shortDescription} onChange={(value) => update('shortDescription', value)} disabled={saving} />}
      <Field label={isRestaurant ? t('content.cuisine') : t('content.category')} value={isRestaurant ? values.cuisine : values.category} onChange={(value) => update(isRestaurant ? 'cuisine' : 'category', value)} disabled={saving} />
      {!isRestaurant && <Field label={t('content.displayOrder')} type="number" min="0" value={values.displayOrder} onChange={(value) => update('displayOrder', value)} disabled={saving} />}
      {isGallery && <Field label={t('content.altText')} value={values.altText} onChange={(value) => update('altText', value)} disabled={saving} />}
      {isRestaurant && <><Field label={t('content.openingHours')} value={values.openingHours} onChange={(value) => update('openingHours', value)} disabled={saving} /><Field label={t('content.location')} value={values.location} onChange={(value) => update('location', value)} disabled={saving} /><Field label={t('content.contact')} value={values.contact} onChange={(value) => update('contact', value)} disabled={saving} /></>}
      <label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold text-text">{t('content.description')}</span><textarea rows="4" value={values.description} onChange={(event) => update('description', event.target.value)} disabled={saving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm" /></label>
      {isRestaurant && <label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold text-text">{t('content.highlights')}</span><textarea rows="4" value={values.highlights} onChange={(event) => update('highlights', event.target.value)} disabled={saving} placeholder={t('content.highlightsPlaceholder')} className="w-full rounded-control border border-border px-3 py-2.5 text-sm" /></label>}
    </div>
    <div className="mt-4 flex flex-wrap gap-5 text-sm"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={values.isActive} onChange={(event) => update('isActive', event.target.checked)} disabled={saving} />{t('content.active')}</label><label className="inline-flex items-center gap-2"><input type="checkbox" checked={values.isPublished} onChange={(event) => update('isPublished', event.target.checked)} disabled={saving} />{t('content.published')}</label></div>
    <div className="mt-5 rounded-control border border-border p-4"><p className="text-sm font-semibold text-text">{t('content.image')}</p><div className="mt-3 grid gap-4 sm:grid-cols-2"><div className="overflow-hidden rounded-control bg-brand-soft">{preview ? <img src={preview} alt={t('content.preview')} className="aspect-[4/3] w-full object-cover" /> : item ? <ContentImage item={item} label={t('content.noImage')} /> : <div className="flex aspect-[4/3] items-center justify-center text-sm text-brand">{t('content.noImage')}</div>}</div><div className="flex flex-col justify-center gap-3"><label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-control border border-border px-3 py-2.5 text-sm font-semibold text-brand"><ImagePlus size={16} />{item?.image ? t('content.replaceImage') : t('content.uploadImage')}<input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="sr-only" onChange={choose} disabled={saving} /></label>{item?.image && !file && <button type="button" onClick={() => setRemoveImage(true)} disabled={saving || removeImage} className="inline-flex w-fit items-center gap-2 rounded-control border border-danger/30 px-3 py-2.5 text-sm font-semibold text-danger"><Trash2 size={16} />{t('content.removeImage')}</button>}{removeImage && <p className="text-xs text-danger-dark">{t('content.removePending')}</p>}</div></div></div>
    {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} disabled={saving} className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold">{t('content.cancel')}</button><button type="submit" disabled={saving} className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? t('content.saving') : t('content.save')}</button></div>
    {isGallery && item && <button type="button" onClick={deleteEntry} disabled={saving || isDeleting} className="mt-4 inline-flex items-center gap-2 rounded-control border border-danger/30 px-4 py-2.5 text-sm font-semibold text-danger"><Trash2 size={16} />{t('content.deleteEntry')}</button>}
  </form>
}

export default function ContentManagementPage({ initialResource = 'facilities' }) {
  const { t } = useTranslation()
  const [resource, setResource] = useState(initialResource)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(undefined)
  const [feedback, setFeedback] = useState({ message: '', error: false })
  const { data, isLoading, isError, refetch } = useListContentQuery(resource)
  const [create, { isLoading: isCreating }] = useCreateContentMutation()
  const [update, { isLoading: isUpdating }] = useUpdateContentMutation()
  const filtered = useMemo(() => { const items = data?.data?.items || []; const q = search.trim().toLowerCase(); return q ? items.filter((item) => [item.name, item.description, item.category, item.cuisine].some((value) => value?.toLowerCase().includes(q))) : items }, [data, search])
  const saving = isCreating || isUpdating
  const save = async ({ values, file, removeImage }) => { try { if (editing) await update({ resource, id: editing._id, values, file, removeImage }).unwrap(); else await create({ resource, values, file }).unwrap(); setFeedback({ message: t('content.saved'), error: false }); setEditing(undefined) } catch { setFeedback({ message: t('content.saveError'), error: true }) } }
  const label = titleKey(resource)
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('content.eyebrow')}</p><h1 className="mt-2 font-heading text-3xl font-bold text-brand">{t(`content.${label}Title`)}</h1><p className="mt-2 max-w-2xl text-sm text-text-secondary">{t('content.descriptionPage')}</p></div><button type="button" onClick={() => setEditing(null)} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} />{t(`content.create${label}`)}</button></div><div className="flex flex-wrap gap-2">{resources.map((tab) => <button key={tab} type="button" onClick={() => { setResource(tab); setSearch(''); setEditing(undefined) }} className={`rounded-full px-4 py-2 text-sm font-semibold ${resource === tab ? 'bg-brand text-white' : 'border border-border bg-white text-text-secondary'}`}>{t(`content.${titleKey(tab)}`)}</button>)}</div>{feedback.message && <div className={`rounded-control px-4 py-3 text-sm ${feedback.error ? 'bg-danger-soft text-danger-dark' : 'bg-success-soft text-success-dark'}`} role="alert">{feedback.message}</div>}<section className="rounded-card border border-border bg-white p-5 shadow-card"><label className="block max-w-xl"><span className="mb-1 block text-sm font-semibold text-text">{t('content.search')}</span><span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('content.searchPlaceholder')} className="w-full rounded-control border border-border py-2.5 pl-10 pr-3 text-sm" /></span></label></section><section className="overflow-hidden rounded-card border border-border bg-white shadow-card"><div className="border-b border-border px-5 py-4"><h2 className="font-heading text-xl font-semibold">{t('content.items')} ({filtered.length})</h2></div>{isLoading ? <p className="p-6 text-sm text-text-muted">{t('content.loading')}</p> : isError ? <div className="p-6"><p className="text-sm text-danger-dark">{t('content.loadError')}</p><button type="button" onClick={refetch} className="mt-3 rounded-control bg-brand px-3 py-2 text-sm font-semibold text-white">{t('content.retry')}</button></div> : filtered.length === 0 ? <p className="p-6 text-sm text-text-muted">{search ? t('content.noMatches') : t('content.empty')}</p> : <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((item) => <article key={item._id} className="overflow-hidden rounded-card border border-border bg-white shadow-card"><ContentImage item={item} label={item.name} /><div className="p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-heading text-lg font-bold text-brand">{item.name}</h3>{(item.category || item.cuisine) && <p className="mt-1 text-xs uppercase tracking-wide text-text-muted">{item.category || item.cuisine}</p>}</div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.isActive && item.isPublished ? 'bg-success-soft text-success-dark' : 'bg-surface-muted text-text-muted'}`}>{item.isActive && item.isPublished ? t('content.published') : t('content.draft')}</span></div>{item.description && <p className="mt-3 line-clamp-3 text-sm text-text-secondary">{item.description}</p>}<button type="button" onClick={() => setEditing(item)} disabled={saving} className="mt-4 inline-flex items-center gap-1 rounded-control border border-border px-3 py-2 text-xs font-semibold text-brand"><Edit3 size={14} />{t('content.edit')}</button></div></article>)}</div>}</section><Dialog open={editing !== undefined} onClose={() => { if (!saving) setEditing(undefined) }} titleId="content-form-title"><Form resource={resource} item={editing} onClose={() => setEditing(undefined)} onSave={save} saving={saving} /></Dialog></div>
}

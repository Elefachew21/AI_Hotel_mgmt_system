import { useEffect, useState } from 'react'
import { ImagePlus, Trash2, Upload, X } from 'lucide-react'
import PermissionGate from '../../auth/PermissionGate'
import Dialog from '../../../components/ui/Dialog'
import { useRemoveRoomTypeImageMutation, useUploadRoomTypeImageMutation } from '../roomsApi'
import { useTranslation } from '../../../i18n'
import { resolveImageUrl } from '../../../services/api/imageUrl'

export default function RoomTypeImageManager({ roomType, onFeedback }) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState(null)
  const [failedImageUrl, setFailedImageUrl] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [upload, { isLoading: isUploading }] = useUploadRoomTypeImageMutation()
  const [remove, { isLoading: isRemoving }] = useRemoveRoomTypeImageMutation()
  const isBusy = isUploading || isRemoving
  const imageUrl = resolveImageUrl(roomType.image)

  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url) }, [preview])
  const chooseFile = (event) => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return onFeedback(t('roomTypes.imageTypeError'), true); if (file.size > 5 * 1024 * 1024) return onFeedback(t('roomTypes.imageSizeError'), true); setPreview({ file, url: URL.createObjectURL(file) }) }
  const submit = async () => { if (!preview?.file || isBusy) return; try { const result = await upload({ id: roomType._id, file: preview.file }).unwrap(); if (!result?.data?.roomType?.image) throw new Error(t('roomTypes.imageUploadError')); setPreview(null); setFailedImageUrl(null); onFeedback(t('roomTypes.imageUploaded')) } catch (requestError) { onFeedback(requestError?.data?.message || requestError?.error || requestError?.message || t('roomTypes.imageUploadError'), true) } }
  const removeImage = async () => { if (!roomType.image?.assetId || isBusy) return; try { await remove({ id: roomType._id, assetId: roomType.image.assetId }).unwrap(); setConfirmOpen(false); onFeedback(t('roomTypes.imageRemoved')) } catch (requestError) { onFeedback(requestError?.data?.message || requestError?.error || t('roomTypes.imageRemoveError'), true) } }
  const showImage = imageUrl && failedImageUrl !== imageUrl

  return <div className="min-w-[210px] max-w-[250px]"><div className="overflow-hidden rounded-control border border-border bg-brand-soft">{preview ? <img src={preview.url} alt={t('roomTypes.imagePreview')} className="aspect-[4/3] w-full object-cover" /> : showImage ? <img src={imageUrl} alt={t('roomTypes.imageAlt', { name: roomType.name })} className="aspect-[4/3] w-full object-cover" onError={() => setFailedImageUrl(imageUrl)} /> : <div className="flex aspect-[4/3] items-center justify-center px-3 text-center text-xs font-semibold text-brand">{t('roomTypes.noImage')}</div>}</div><PermissionGate permission="room-types:update"><div className="mt-2 flex flex-wrap gap-2"><label className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-border px-2.5 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"><Upload size={14} />{imageUrl ? t('roomTypes.replaceImage') : t('roomTypes.uploadImage')}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={chooseFile} disabled={isBusy} /></label>{preview && <><button type="button" onClick={submit} disabled={isBusy} className="inline-flex items-center gap-1 rounded-control bg-brand px-2.5 py-2 text-xs font-semibold text-white disabled:opacity-60"><ImagePlus size={14} />{isBusy ? t('roomTypes.uploadingImage') : t('roomTypes.saveImage')}</button><button type="button" onClick={() => setPreview(null)} disabled={isBusy} className="rounded-control border border-border p-2 text-text-muted hover:bg-surface-muted" aria-label={t('roomTypes.cancelImage')}><X size={14} /></button></>}{!preview && imageUrl && <button type="button" onClick={() => setConfirmOpen(true)} disabled={isBusy} className="inline-flex items-center gap-1 rounded-control border border-danger/30 px-2.5 py-2 text-xs font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"><Trash2 size={14} />{t('roomTypes.removeImage')}</button>}</div></PermissionGate><Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} titleId={`remove-room-type-image-${roomType._id}`}><div className="p-6"><h2 id={`remove-room-type-image-${roomType._id}`} className="font-heading text-xl font-bold text-text">{t('roomTypes.removeImageTitle')}</h2><p className="mt-3 text-sm leading-6 text-text-secondary">{t('roomTypes.removeImageText')}</p><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setConfirmOpen(false)} className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-text">{t('roomTypes.cancel')}</button><button type="button" onClick={removeImage} disabled={isBusy} className="rounded-control bg-danger px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{t('roomTypes.removeImage')}</button></div></div></Dialog></div>
}

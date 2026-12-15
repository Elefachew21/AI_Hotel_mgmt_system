import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { BedDouble, ChevronLeft, ChevronRight, Edit3, Eraser, Eye, Plus, Search, X } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import PermissionGate from '../../auth/PermissionGate'
import { selectHasPermission } from '../../auth/authSelectors'
import { useListUsersQuery } from '../../rbac/rbacApi'
import { useAssignHousekeeperMutation, useCreateRoomMutation, useGetRoomQuery, useListBedTypesQuery, useListRoomTypesQuery, useListRoomsQuery, useUpdateRoomMutation } from '../roomsApi'
import { roomStatusClass } from '../roomStatus'

const statuses = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'DIRTY', 'CLEANING', 'OUT_OF_SERVICE']

function RoomStatusBadge({ status }) {
  const { t } = useTranslation()
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${roomStatusClass(status)}`}>{t(`rooms.statuses.${status}`)}</span>
}

function RoomFormModal({ room, roomTypes, housekeepers, canAssignHousekeeper, isSaving, errorMessage, onClose, onSubmit }) {
  const { t } = useTranslation()
  const [values, setValues] = useState({ roomNumber: room?.roomNumber || '', roomTypeRef: room?.roomTypeRef?._id || '', floor: room?.floor ?? '', capacity: room?.capacity ?? '', pricePerNight: room?.pricePerNight ?? '', description: room?.description || '', assignedHousekeeper: room?.assignedHousekeeper?._id || room?.assignedHousekeeper || '' })
  const [validation, setValidation] = useState('')
  const selectedType = roomTypes.find((type) => type._id === values.roomTypeRef)
  const submit = (event) => {
    event.preventDefault()
    if (!values.roomNumber.trim() || values.floor === '' || (!room && !values.roomTypeRef)) return setValidation(t('rooms.formRequired'))
    if (!Number.isInteger(Number(values.floor)) || Number(values.floor) < 0) return setValidation(t('rooms.formFloor'))
    if (values.capacity !== '' && (!Number.isInteger(Number(values.capacity)) || Number(values.capacity) < 1)) return setValidation(t('rooms.formCapacity'))
    if (values.pricePerNight !== '' && (!Number.isFinite(Number(values.pricePerNight)) || Number(values.pricePerNight) < 0)) return setValidation(t('rooms.formPrice'))
    setValidation('')
    const body = { roomNumber: values.roomNumber.trim(), floor: Number(values.floor), description: values.description.trim() }
    if (values.roomTypeRef) body.roomTypeRef = values.roomTypeRef
    if (values.capacity !== '') body.capacity = Number(values.capacity)
    if (values.pricePerNight !== '') body.pricePerNight = Number(values.pricePerNight)
    onSubmit({ ...body, assignedHousekeeper: canAssignHousekeeper ? (values.assignedHousekeeper || null) : undefined })
  }
  return <div className="fixed inset-0 z-300 flex items-center justify-center bg-deep-plum/40 p-4" role="dialog" aria-modal="true" aria-labelledby="room-form-title"><div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-card border border-border bg-white p-6 shadow-elevated"><div className="flex items-start justify-between gap-4"><div><h2 id="room-form-title" className="font-heading text-2xl font-bold text-brand">{room ? t('rooms.editTitle') : t('rooms.createTitle')}</h2><p className="mt-1 text-sm text-text-secondary">{t('rooms.formDescription')}</p></div><button type="button" onClick={onClose} disabled={isSaving} aria-label={t('rooms.close')} className="rounded-control p-2 text-text-muted hover:bg-brand-soft focus:outline-none focus:ring-2 focus:ring-brand"><X size={19} /></button></div><form onSubmit={submit} className="mt-6 space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.roomNumber')}</span><input autoFocus value={values.roomNumber} onChange={(event) => setValues({ ...values, roomNumber: event.target.value })} disabled={isSaving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label><label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.roomType')}</span><select value={values.roomTypeRef} onChange={(event) => setValues({ ...values, roomTypeRef: event.target.value })} disabled={isSaving || Boolean(room && !room.roomTypeRef)} className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"><option value="">{room ? t('rooms.legacyType') : t('rooms.selectRoomType')}</option>{roomTypes.map((type) => <option key={type._id} value={type._id}>{type.name} ({type.code})</option>)}</select></label><label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.floor')}</span><input type="number" min="0" step="1" value={values.floor} onChange={(event) => setValues({ ...values, floor: event.target.value })} disabled={isSaving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label><label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.occupancy')}</span><input type="number" min="1" step="1" value={values.capacity} onChange={(event) => setValues({ ...values, capacity: event.target.value })} disabled={isSaving} placeholder={selectedType ? String(selectedType.maxOccupancy) : undefined} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label><label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.price')}</span><input type="number" min="0" step="0.01" value={values.pricePerNight} onChange={(event) => setValues({ ...values, pricePerNight: event.target.value })} disabled={isSaving} placeholder={selectedType ? String(selectedType.basePrice) : undefined} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>{canAssignHousekeeper && <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.assignedHousekeeper')}</span><select value={values.assignedHousekeeper} onChange={(event) => setValues({ ...values, assignedHousekeeper: event.target.value })} disabled={isSaving} className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"><option value="">{t('rooms.noHousekeeper')}</option>{housekeepers.map((person) => <option key={person._id} value={person._id}>{person.firstName} {person.lastName}</option>)}</select>{!housekeepers.length && <span className="mt-1 block text-xs text-text-muted">{t('rooms.noHousekeepers')}</span>}</label>}</div>{selectedType && <div className="rounded-control border border-brand/20 bg-brand-soft p-3 text-sm text-text-secondary"><span className="font-semibold text-brand">{selectedType.name}</span><span className="ml-2">{selectedType.description || t('rooms.noTypeDescription')}</span></div>}<label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.descriptionField')}</span><textarea rows="3" value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} disabled={isSaving} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>{validation && <p className="text-sm text-danger" role="alert">{validation}</p>}{errorMessage && <p className="text-sm text-danger" role="alert">{errorMessage}</p>}<div className="flex justify-end gap-3"><button type="button" onClick={onClose} disabled={isSaving} className="rounded-control border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary hover:bg-brand-soft">{t('common.cancel')}</button><button type="submit" disabled={isSaving} className="rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60">{isSaving ? t('rooms.saving') : room ? t('rooms.saveChanges') : t('rooms.createRoom')}</button></div></form></div></div>
}

function RoomDetailsModal({ roomId, canEdit, onEdit, onClose }) {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useGetRoomQuery(roomId)
  const room = data?.data?.room
  return <div className="fixed inset-0 z-300 flex items-center justify-center bg-deep-plum/40 p-4" role="dialog" aria-modal="true" aria-labelledby="room-details-title"><div className="w-full max-w-2xl rounded-card border border-border bg-white p-6 shadow-elevated"><div className="flex items-start justify-between gap-4"><div><h2 id="room-details-title" className="font-heading text-2xl font-bold text-brand">{t('rooms.detailsTitle')}</h2><p className="mt-1 text-sm text-text-secondary">{t('rooms.detailsDescription')}</p></div><button type="button" onClick={onClose} aria-label={t('rooms.close')} className="rounded-control p-2 text-text-muted hover:bg-brand-soft focus:outline-none focus:ring-2 focus:ring-brand"><X size={19} /></button></div>{isLoading ? <p className="mt-6 text-sm text-text-muted">{t('rooms.loadingDetails')}</p> : isError || !room ? <p className="mt-6 text-sm text-danger">{t('rooms.detailsError')}</p> : <div className="mt-6 grid gap-4 sm:grid-cols-2"><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.roomNumber')}</dt><dd className="mt-1 font-semibold text-text">{room.roomNumber}</dd></div><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.roomType')}</dt><dd className="mt-1 text-text-secondary">{room.roomTypeRef?.name || room.roomType || t('rooms.unavailable')}</dd></div><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.floor')}</dt><dd className="mt-1 text-text-secondary">{room.floor}</dd></div><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.occupancy')}</dt><dd className="mt-1 text-text-secondary">{room.capacity}</dd></div><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.price')}</dt><dd className="mt-1 text-text-secondary">{room.pricePerNight} {room.roomTypeRef?.currency || ''}</dd></div><div><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.status')}</dt><dd className="mt-1"><RoomStatusBadge status={room.status} /></dd></div><div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.assignedHousekeeper')}</dt><dd className="mt-1 text-text-secondary">{room.assignedHousekeeper ? `${room.assignedHousekeeper.firstName} ${room.assignedHousekeeper.lastName}` : t('rooms.noHousekeeper')}</dd></div><div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-text-muted">{t('rooms.descriptionField')}</dt><dd className="mt-1 text-text-secondary">{room.description || t('rooms.unavailable')}</dd></div></div>}{room && canEdit && <div className="mt-6 flex justify-end"><button type="button" onClick={() => onEdit(room)} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"><Edit3 size={16} />{t('rooms.editRoom')}</button></div>}</div></div>
}

export default function RoomsPage() {
  const { t } = useTranslation()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [roomTypeId, setRoomTypeId] = useState('')
  const [status, setStatus] = useState('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [bedTypeId, setBedTypeId] = useState('')
  const [floor, setFloor] = useState('')
  const [page, setPage] = useState(1)
  const [detailId, setDetailId] = useState(null)
  const [formRoom, setFormRoom] = useState(undefined)
  const [formError, setFormError] = useState('')
  const [feedback, setFeedback] = useState('')
  const canEdit = useSelector(selectHasPermission('rooms:update'))
  const canAssignHousekeeper = useSelector(selectHasPermission('rooms:assign-housekeeper'))
  const [createRoom, { isLoading: isCreating }] = useCreateRoomMutation()
  const [updateRoom, { isLoading: isUpdating }] = useUpdateRoomMutation()
  const [assignHousekeeper, { isLoading: isAssigning }] = useAssignHousekeeperMutation()
  const { data: staffData, isError: staffError } = useListUsersQuery({ page: 1, limit: 100, role: 'HOUSEKEEPER', status: 'ACTIVE' }, { skip: !canAssignHousekeeper })

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const filters = { page, limit: 25, search, roomTypeId, status, minPrice, maxPrice, bedTypeId, floor }
  const isPriceRangeInvalid = minPrice !== '' && maxPrice !== '' && Number(minPrice) > Number(maxPrice)
  const { data, isLoading, isFetching, isError, refetch } = useListRoomsQuery(filters, { skip: isPriceRangeInvalid })
  const { data: roomTypeData, isError: roomTypesError } = useListRoomTypesQuery()
  const { data: bedTypeData, isError: bedTypesError } = useListBedTypesQuery()
  const rooms = data?.data?.rooms || []
  const pagination = data?.pagination
  const roomTypes = roomTypeData?.data?.roomTypes || []
  const bedTypes = bedTypeData?.data?.bedTypes || []
  const housekeepers = staffData?.data?.users || []
  const hasFilters = Boolean(searchInput || roomTypeId || status || minPrice || maxPrice || bedTypeId || floor)
  const isSaving = isCreating || isUpdating || isAssigning

  const clearFilters = () => {
    setSearchInput('')
    setSearch('')
    setRoomTypeId('')
    setStatus('')
    setMinPrice('')
    setMaxPrice('')
    setBedTypeId('')
    setFloor('')
    setPage(1)
  }

  const submitRoom = async (body) => {
    try {
      const { assignedHousekeeper, ...roomBody } = body
      const saved = formRoom ? await updateRoom({ id: formRoom._id, ...roomBody }).unwrap() : await createRoom(roomBody).unwrap()
      const roomId = formRoom?._id || saved?.data?.room?._id || saved?.room?._id
      if (canAssignHousekeeper && roomId && assignedHousekeeper !== undefined && (formRoom ? (formRoom.assignedHousekeeper?._id || formRoom.assignedHousekeeper || '') !== assignedHousekeeper : assignedHousekeeper)) {
        await assignHousekeeper({ id: roomId, housekeeperId: assignedHousekeeper }).unwrap()
      }
      setFormRoom(undefined)
      setFormError('')
      setFeedback(formRoom ? t('rooms.updated') : t('rooms.created'))
    } catch (error) {
      const message = error?.status === 409 ? t('rooms.duplicateRoom') : t('rooms.saveError')
      setFormError(message)
    }
  }

  const formatPrice = (room) => {
    const currency = room.roomTypeRef?.currency
    const value = Number(room.pricePerNight)
    if (!Number.isFinite(value)) return t('rooms.unavailable')
    return currency ? `${value.toLocaleString()} ${currency}` : value.toLocaleString()
  }

  return <div className="space-y-6">
    <section className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">{t('rooms.workspace')}</p><h1 className="mt-1 font-heading text-3xl font-bold text-brand">{t('rooms.title')}</h1><p className="mt-2 max-w-2xl text-sm text-text-secondary">{t('rooms.description')}</p></div><div className="flex items-center gap-4">{pagination && <p className="text-sm text-text-muted">{t('rooms.resultCount', { count: pagination.totalRooms })}</p>}<PermissionGate permission="rooms:create"><button type="button" onClick={() => { setFormRoom(null); setFormError('') }} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"><Plus size={17} />{t('rooms.createRoom')}</button></PermissionGate></div>
    </section>

    <section className="rounded-card border border-border bg-white p-4 shadow-card" aria-labelledby="room-filters-heading">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="room-filters-heading" className="font-heading text-lg font-semibold text-text">{t('rooms.filters')}</h2>{hasFilters && <button type="button" onClick={clearFilters} className="inline-flex items-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-brand hover:bg-brand-soft focus:outline-none focus:ring-2 focus:ring-brand"><Eraser size={16} />{t('rooms.clearFilters')}</button>}</div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.search')}</span><span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={17} /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder={t('rooms.searchPlaceholder')} className="w-full rounded-control border border-border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" /></span></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.roomType')}</span><select value={roomTypeId} onChange={(event) => { setRoomTypeId(event.target.value); setPage(1) }} className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"><option value="">{t('rooms.allRoomTypes')}</option>{roomTypes.map((type) => <option key={type._id} value={type._id}>{type.name} ({type.code})</option>)}</select></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.status')}</span><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"><option value="">{t('rooms.allStatuses')}</option>{statuses.map((value) => <option key={value} value={value}>{t(`rooms.statuses.${value}`)}</option>)}</select></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.minPrice')}</span><input type="number" min="0" value={minPrice} onChange={(event) => { setMinPrice(event.target.value); setPage(1) }} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.maxPrice')}</span><input type="number" min="0" value={maxPrice} onChange={(event) => { setMaxPrice(event.target.value); setPage(1) }} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.bedType')}</span><select value={bedTypeId} onChange={(event) => { setBedTypeId(event.target.value); setPage(1) }} className="w-full rounded-control border border-border bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"><option value="">{t('rooms.allBedTypes')}</option>{bedTypes.map((type) => <option key={type._id} value={type._id}>{type.name} ({type.code})</option>)}</select></label>
        <label><span className="mb-1 block text-sm font-semibold text-text">{t('rooms.floor')}</span><input type="number" min="0" step="1" value={floor} onChange={(event) => { setFloor(event.target.value); setPage(1) }} className="w-full rounded-control border border-border px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /></label>
      </div>
      {isPriceRangeInvalid && <p className="mt-3 text-sm text-danger" role="alert">{t('rooms.invalidPriceRange')}</p>}
      {(roomTypesError || bedTypesError) && <p className="mt-3 text-sm text-text-muted">{t('rooms.referenceDataUnavailable')}</p>}
    </section>
    {!roomTypes.length && !roomTypesError && <div className="rounded-card border border-warning/25 bg-warning-soft p-4 text-sm text-warning-dark"><p className="font-semibold">{t('rooms.noRoomTypes')}</p><p className="mt-1">{t('rooms.noRoomTypesText')}</p><PermissionGate permission="room-types:read"><Link to="/staff/room-types" className="mt-3 inline-flex font-semibold underline">{t('rooms.manageRoomTypes')}</Link></PermissionGate></div>}

    {feedback && <div className="flex items-center justify-between rounded-control border border-success/20 bg-success-soft px-4 py-3 text-sm text-success-dark" role="status"><span>{feedback}</span><button type="button" onClick={() => setFeedback('')} aria-label={t('rooms.close')}><X size={16} /></button></div>}
    <section className="overflow-hidden rounded-card border border-border bg-white shadow-card" aria-live="polite">
      {isLoading || isFetching ? <div className="p-8 text-center text-sm text-text-muted">{t('rooms.loading')}</div> : isError ? <div className="p-8 text-center"><p className="text-sm text-danger">{t('rooms.error')}</p><button type="button" onClick={refetch} className="mt-3 rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover focus:outline-none focus:ring-2 focus:ring-brand">{t('common.tryAgain')}</button></div> : rooms.length === 0 ? <div className="p-10 text-center"><BedDouble className="mx-auto text-brand" size={28} /><h2 className="mt-3 font-heading text-lg font-semibold text-text">{hasFilters ? t('rooms.noMatches') : t('rooms.noRooms')}</h2><p className="mt-2 text-sm text-text-secondary">{hasFilters ? t('rooms.noMatchesText') : t('rooms.noRoomsText')}</p></div> : <><div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="border-b border-border bg-brand-soft/40 text-xs uppercase tracking-wide text-text-muted"><tr><th className="px-5 py-3">{t('rooms.roomNumber')}</th><th className="px-5 py-3">{t('rooms.roomType')}</th><th className="px-5 py-3">{t('rooms.floor')}</th><th className="px-5 py-3">{t('rooms.occupancy')}</th><th className="px-5 py-3">{t('rooms.price')}</th><th className="px-5 py-3">{t('rooms.status')}</th><th className="px-5 py-3">{t('rooms.actions')}</th></tr></thead><tbody className="divide-y divide-border">{rooms.map((room) => <tr key={room._id} className="hover:bg-app-bg"><td className="px-5 py-4 font-semibold text-text">{room.roomNumber}</td><td className="px-5 py-4 text-text-secondary">{room.roomTypeRef?.name || room.roomType || t('rooms.unavailable')}</td><td className="px-5 py-4 text-text-secondary">{room.floor}</td><td className="px-5 py-4 text-text-secondary">{room.capacity}</td><td className="px-5 py-4 text-text-secondary">{formatPrice(room)}</td><td className="px-5 py-4"><RoomStatusBadge status={room.status} /></td><td className="px-5 py-4"><div className="flex gap-2"><button type="button" onClick={() => setDetailId(room._id)} className="rounded-control p-2 text-brand hover:bg-brand-soft" aria-label={`${t('rooms.viewDetails')} ${room.roomNumber}`}><Eye size={17} /></button><PermissionGate permission="rooms:update"><button type="button" onClick={() => { setFormRoom(room); setFormError('') }} className="rounded-control p-2 text-brand hover:bg-brand-soft" aria-label={`${t('rooms.editRoom')} ${room.roomNumber}`}><Edit3 size={17} /></button></PermissionGate></div></td></tr>)}</tbody></table></div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4"><p className="text-sm text-text-muted">{pagination ? t('rooms.page', { current: pagination.currentPage, total: pagination.totalPages || 1 }) : ''}</p><div className="flex gap-2"><button type="button" disabled={!pagination?.hasPreviousPage} onClick={() => setPage((value) => value - 1)} className="rounded-control border border-border p-2 text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40" aria-label={t('rooms.previous')}><ChevronLeft size={18} /></button><button type="button" disabled={!pagination?.hasNextPage} onClick={() => setPage((value) => value + 1)} className="rounded-control border border-border p-2 text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40" aria-label={t('rooms.next')}><ChevronRight size={18} /></button></div></div></>}
    </section>
    {detailId && <RoomDetailsModal roomId={detailId} canEdit={canEdit} onClose={() => setDetailId(null)} onEdit={(room) => { setDetailId(null); setFormRoom(room); setFormError('') }} />}
    {formRoom !== undefined && <RoomFormModal key={formRoom?._id || 'create'} room={formRoom} roomTypes={roomTypes} housekeepers={housekeepers} canAssignHousekeeper={canAssignHousekeeper} isSaving={isSaving} errorMessage={formError || (staffError ? t('rooms.housekeepersError') : '')} onClose={() => { if (!isSaving) setFormRoom(undefined) }} onSubmit={submitRoom} />}
  </div>
}

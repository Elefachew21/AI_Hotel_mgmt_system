import RestaurantTableReservationsPanel from '../components/RestaurantTableReservationsPanel'

export default function RestaurantReservationsPage() {
  return <div className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">Restaurant operations</p><h1 className="mt-2 font-heading text-3xl font-bold text-text">Table reservations</h1><p className="mt-1 text-text-muted">Review and manage independent restaurant table requests.</p></header><RestaurantTableReservationsPanel /></div>
}

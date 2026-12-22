import RestaurantTableReservationsPanel from '../components/RestaurantTableReservationsPanel';
import { useTranslation } from '../../../i18n';

export default function RestaurantReservationsPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">
          {t('restaurantReservations.eyebrow')}
        </p>
        <h1 className="mt-2 font-heading text-3xl font-bold text-text">
          {t('restaurantReservations.title')}
        </h1>
        <p className="mt-1 text-text-muted">
          {t('restaurantReservations.description')}
        </p>
      </header>
      <RestaurantTableReservationsPanel />
    </div>
  );
}

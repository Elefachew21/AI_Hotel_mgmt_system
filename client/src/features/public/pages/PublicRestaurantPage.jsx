import { ArrowRight, Clock3, MapPin, UtensilsCrossed } from 'lucide-react';
import PublicHeader from '../components/PublicHeader';
import PublicImageOverlayCard from '../components/PublicImageOverlayCard';
import { useGetPublicMenuQuery } from '../publicRestaurantApi';
import { useListPublicContentQuery } from '../../content/contentApi';
import { resolveImageUrl } from '../../../services/api/imageUrl';
import { useTranslation } from '../../../i18n';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCreateRestaurantTableReservationMutation } from '../../restaurant/restaurantWorkflowApi';

function RestaurantImage({ profile }) {
  const [failed, setFailed] = useState(false);
  const url = resolveImageUrl(profile?.image);
  return (
    <PublicImageOverlayCard
      src={failed ? null : url}
      alt={profile?.name}
      title={profile?.name}
      description={profile?.shortDescription || profile?.description}
      onImageError={() => setFailed(true)}
    />
  );
}

function MenuHighlightCard({ item }) {
  const [failed, setFailed] = useState(false);
  const url = resolveImageUrl(item.image);
  return (
    <PublicImageOverlayCard
      src={failed ? null : url}
      alt={item.name}
      title={item.name}
      category={item.category}
      description={item.description}
      onImageError={() => setFailed(true)}
    />
  );
}

function ReservationForm({ t }) {
  const [create, state] = useCreateRestaurantTableReservationMutation();
  const [form, setForm] = useState({
    reservationDate: '',
    reservationTime: '',
    partySize: 2,
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    seatingPreference: '',
    notes: '',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const update = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const response = await create({
        ...form,
        partySize: Number(form.partySize),
      }).unwrap();
      setResult(response.data?.reservation);
    } catch (failure) {
      setError(
        failure?.data?.message || t('publicRestaurant.reservationError'),
      );
    }
  };
  if (result)
    return (
      <div className="rounded-card border border-brand/20 bg-brand-soft p-6">
        <h3 className="font-heading text-2xl font-bold text-brand">
          {t('publicRestaurant.reservationSubmitted')}
        </h3>
        <p className="mt-4 text-sm text-text-secondary">
          {t('publicRestaurant.reservationReference')}:{' '}
          <strong>{result.reservationNumber}</strong>
        </p>
        <p className="mt-1 text-sm text-text-secondary">
          {t('publicRestaurant.reservationStatus')}: {result.status}
        </p>
        <Link
          to={`/restaurant/reservations/${result.publicToken}`}
          className="mt-5 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white"
        >
          View reservation
        </Link>
        <button
          type="button"
          onClick={() => setResult(null)}
          className="ml-3 mt-5 text-sm font-semibold text-brand underline"
        >
          {t('publicRestaurant.reserveAnother')}
        </button>
      </div>
    );
  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
      {[
        ['guestName', 'name', 'text'],
        ['guestEmail', 'email', 'email'],
        ['guestPhone', 'phone', 'tel'],
        ['reservationDate', 'date', 'date'],
        ['reservationTime', 'time', 'time'],
      ].map(([key, label, type]) => (
        <label key={key} className="text-sm font-semibold text-text">
          <span className="mb-1 block">{t(`publicRestaurant.${label}`)}</span>
          <input
            required
            type={type}
            value={form[key]}
            min={
              key === 'reservationDate'
                ? new Date().toISOString().slice(0, 10)
                : undefined
            }
            onChange={(event) => update(key, event.target.value)}
            className="w-full rounded-control border border-border bg-white px-3 py-2.5"
          />
        </label>
      ))}
      <label className="text-sm font-semibold text-text">
        <span className="mb-1 block">{t('publicRestaurant.guests')}</span>
        <input
          required
          type="number"
          min="1"
          max="50"
          value={form.partySize}
          onChange={(event) => update('partySize', event.target.value)}
          className="w-full rounded-control border border-border bg-white px-3 py-2.5"
        />
      </label>
      <label className="text-sm font-semibold text-text">
        <span className="mb-1 block">{t('publicRestaurant.seating')}</span>
        <input
          value={form.seatingPreference}
          onChange={(event) => update('seatingPreference', event.target.value)}
          className="w-full rounded-control border border-border bg-white px-3 py-2.5"
        />
      </label>
      <label className="text-sm font-semibold text-text md:col-span-2">
        <span className="mb-1 block">{t('publicRestaurant.notes')}</span>
        <textarea
          rows="3"
          maxLength="500"
          value={form.notes}
          onChange={(event) => update('notes', event.target.value)}
          className="w-full rounded-control border border-border bg-white px-3 py-2.5"
        />
      </label>
      {error && (
        <p className="text-sm text-danger-dark md:col-span-2" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={state.isLoading}
        className="w-fit rounded-control bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
      >
        {state.isLoading
          ? t('publicRestaurant.submittingReservation')
          : t('publicRestaurant.submitReservation')}
      </button>
    </form>
  );
}

export default function PublicRestaurantPage() {
  const { t } = useTranslation();
  const {
    data: profileData,
    isLoading: profileLoading,
    isError: profileError,
    refetch: refetchProfile,
  } = useListPublicContentQuery('restaurant');
  const {
    data: menuData,
    isLoading: menuLoading,
    isError: menuError,
    refetch: refetchMenu,
  } = useGetPublicMenuQuery();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const profile = profileData?.data?.items?.[0];
  const items = menuData?.data?.menuItems || [];
  const categories = useMemo(
    () => [
      'ALL',
      ...new Set(items.map((item) => item.category).filter(Boolean)),
    ],
    [items],
  );
  const visibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (category === 'ALL' || item.category === category) &&
          [item.name, item.description, item.category].some((value) =>
            value?.toLowerCase().includes(query.trim().toLowerCase()),
          ),
      ),
    [items, category, query],
  );
  const loading = profileLoading || menuLoading;
  const error = profileError || menuError;
  return (
    <main className="min-h-screen bg-app-bg text-text">
      <PublicHeader />
      <section className="mx-auto max-w-7xl px-5 py-14 md:px-10 md:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">
              {profile?.name || t('publicRestaurant.eyebrow')}
            </p>
            <h1 className="mt-3 font-heading text-4xl font-bold text-brand md:text-6xl">
              {profile?.name || t('publicRestaurant.title')}
            </h1>
            {profile?.shortDescription && (
              <p className="mt-5 max-w-2xl text-base leading-7 text-text-secondary">
                {profile.shortDescription}
              </p>
            )}
            {!profile && !loading && (
              <p className="mt-5 max-w-2xl text-base leading-7 text-text-secondary">
                {t('publicRestaurant.empty')}
              </p>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#food"
                className="inline-flex items-center gap-2 rounded-control bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2"
              >
                {t('publicRestaurant.viewMenu')} <ArrowRight size={17} />
              </a>
              <a
                href="#reserve"
                className="inline-flex items-center rounded-control border border-brand px-5 py-3 font-semibold text-brand"
              >
                {t('publicRestaurant.reserveTable')}
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-card bg-deep-plum shadow-elevated">
            {profile ? (
              <RestaurantImage profile={profile} />
            ) : (
              <div className="flex min-h-64 items-center justify-center p-10 text-center text-white">
                <div>
                  <UtensilsCrossed
                    className="mx-auto text-champagne"
                    size={48}
                    aria-hidden="true"
                  />
                  <p className="mt-5 font-heading text-2xl font-semibold">
                    {t('publicRestaurant.experience')}
                  </p>
                  <p className="mt-2 text-sm text-white/75">
                    {t('publicRestaurant.experienceText')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
        {profile && (
          <section className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="rounded-card border border-border bg-white p-7 shadow-card">
              <h2 className="font-heading text-2xl font-bold text-brand">
                {t('publicRestaurant.aboutTitle')}
              </h2>
              {profile.description && (
                <p className="mt-4 whitespace-pre-line text-sm leading-7 text-text-secondary">
                  {profile.description}
                </p>
              )}
              {profile.cuisine && (
                <p className="mt-5 text-sm font-semibold text-brand">
                  {profile.cuisine}
                </p>
              )}
              {profile.highlights?.length > 0 && (
                <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-text-secondary">
                  {profile.highlights.map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-4 rounded-card border border-border bg-white p-7 shadow-card">
              {profile.openingHours && (
                <p className="flex gap-3 text-sm text-text-secondary">
                  <Clock3
                    className="shrink-0 text-brand"
                    size={19}
                    aria-hidden="true"
                  />
                  <span>{profile.openingHours}</span>
                </p>
              )}
              {profile.location && (
                <p className="flex gap-3 text-sm text-text-secondary">
                  <MapPin
                    className="shrink-0 text-brand"
                    size={19}
                    aria-hidden="true"
                  />
                  <span>{profile.location}</span>
                </p>
              )}
              {profile.contact && (
                <p className="text-sm text-text-secondary">{profile.contact}</p>
              )}
            </div>
          </section>
        )}
        <section
          id="food"
          className="scroll-mt-24 mt-16 rounded-card border border-border bg-white p-7 shadow-card md:p-10"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-2xl font-bold text-brand">
                {t('publicRestaurant.menuHighlights')}
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                {t('publicRestaurant.description')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="public-menu-search">
                {t('publicRestaurant.searchMenu')}
              </label>
              <input
                id="public-menu-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('publicRestaurant.searchPlaceholder')}
                className="rounded-control border border-border px-3 py-2 text-sm"
              />
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                aria-label={t('publicRestaurant.allCategories')}
                className="rounded-control border border-border bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">
                  {t('publicRestaurant.allCategories')}
                </option>
                {categories.slice(1).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {loading && (
            <p className="mt-4 text-sm text-text-muted" role="status">
              {t('publicRestaurant.loading')}
            </p>
          )}
          {error && (
            <div className="mt-4">
              <p className="text-sm text-danger-dark">
                {t('publicRestaurant.error')}
              </p>
              <button
                type="button"
                onClick={() => {
                  refetchProfile();
                  refetchMenu();
                }}
                className="mt-3 text-sm font-semibold text-brand underline"
              >
                {t('publicRestaurant.tryAgain')}
              </button>
            </div>
          )}
          {!loading && !error && items.length === 0 && (
            <p className="mt-4 text-sm text-text-muted">
              {t('publicRestaurant.empty')}
            </p>
          )}
          {!loading && !error && items.length > 0 && !visibleItems.length && (
            <p className="mt-6 rounded-control bg-surface-muted p-5 text-sm text-text-muted">
              {t('publicRestaurant.noMatches')}
            </p>
          )}
          {!loading && !error && visibleItems.length > 0 && (
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {visibleItems.map((item) => (
                <MenuHighlightCard key={item._id || item.name} item={item} />
              ))}
            </div>
          )}
        </section>
        <section
          id="reserve"
          className="mt-10 rounded-card border border-border bg-white p-7 shadow-card md:p-10"
        >
          <h2 className="font-heading text-2xl font-bold text-brand">
            {t('publicRestaurant.reserveTitle')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">
            {t('publicRestaurant.reserveDescription')}
          </p>
          <div className="mt-6">
            <ReservationForm t={t} />
          </div>
        </section>
      </section>
    </main>
  );
}

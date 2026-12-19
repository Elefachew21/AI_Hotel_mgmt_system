import { ArrowRight, CalendarDays, Heart, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  selectCurrentUser,
  selectIsInitializing,
} from '../../auth/authSelectors';
import { useTranslation } from '../../../i18n';

export default function GuestDashboardPage() {
  const { t } = useTranslation();
  const user = useSelector(selectCurrentUser);
  const isInitializing = useSelector(selectIsInitializing);
  const guestName = user?.firstName || t('guest.guest');
  if (isInitializing && !user)
    return (
      <section
        className="rounded-card border border-border bg-white p-6 shadow-card"
        role="status"
      >
        <p className="text-sm text-text-muted">{t('guest.prepare')}</p>
      </section>
    );
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-card bg-deep-plum p-6 text-white shadow-elevated md:p-10">
        <div
          className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-secondary/30 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne">
            {t('guest.dashboard')}
          </p>
          <h1 className="mt-3 font-heading text-3xl font-bold leading-tight sm:text-4xl">
            {t('guest.welcome', { name: guestName })}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/80 sm:text-base">
            {t('guest.description')}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/guest/book"
              className="inline-flex items-center justify-center gap-2 rounded-control bg-champagne px-5 py-3 text-sm font-bold text-deep-plum hover:bg-champagne-light"
            >
              {t('guest.bookNow')} <ArrowRight size={17} />
            </Link>
            <Link
              to="/guest/profile"
              className="inline-flex items-center justify-center gap-2 rounded-control border border-white/40 px-5 py-3 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
            >
              {t('guest.viewProfile')} <UserRound size={16} />
            </Link>
          </div>
        </div>
      </section>
      <section
        className="grid gap-4 md:grid-cols-3"
        aria-label={t('guest.dashboard')}
      >
        <Link
          to="/guest/profile"
          className="interactive-card rounded-card border border-border bg-white p-6 shadow-card hover:border-brand"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <UserRound size={22} />
          </div>
          <h2 className="mt-5 font-heading text-lg font-semibold text-text">
            {t('guest.profile')}
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {t('guest.profileText')}
          </p>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand">
            {t('guest.viewProfile')} <ArrowRight size={16} />
          </span>
        </Link>
        <Link
          to="/guest/reservations"
          className="interactive-card rounded-card border border-border bg-white p-6 shadow-card hover:border-brand"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary-soft text-secondary">
            <CalendarDays size={22} />
          </div>
          <h2 className="mt-5 font-heading text-lg font-semibold text-text">
            {t('guest.reservations')}
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {t('guestPortal.reservationsText')}
          </p>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand">
            {t('guest.viewReservations')} <ArrowRight size={16} />
          </span>
        </Link>
        <Link
          to="/guest/preferences"
          className="interactive-card rounded-card border border-border bg-white p-6 shadow-card hover:border-brand"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Heart size={22} />
          </div>
          <h2 className="mt-5 font-heading text-lg font-semibold text-text">
            {t('guest.preferences')}
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {t('guestPortal.preferencesText')}
          </p>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand">
            {t('guest.managePreferences')} <ArrowRight size={16} />
          </span>
        </Link>
      </section>
      <section className="rounded-card border border-border bg-white p-6 shadow-card md:flex md:items-center md:justify-between md:gap-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">
            {t('guest.booking')}
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold text-brand">
            {t('guest.bookNow')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">
            {t('guestPortal.bookText')}
          </p>
        </div>
        <Link
          to="/guest/book"
          className="mt-5 inline-flex shrink-0 items-center justify-center gap-2 rounded-control border border-brand px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand-soft md:mt-0"
        >
          {t('guest.bookNow')} <ArrowRight size={16} />
        </Link>
      </section>
    </div>
  );
}

import { useState } from 'react';
import { CalendarDays, Heart, LogOut, Menu, UserRound, X } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useLogoutMutation } from '../../auth/authApi';
import { selectCurrentUser } from '../../auth/authSelectors';
import { clearAuth } from '../../auth/authSlice';
import { removeRefreshToken } from '../../../services/api/tokenStorage';
import LanguageSelector from '../../../components/ui/LanguageSelector';
import ScrollReveal from '../../../components/ui/ScrollReveal';
import { useTranslation } from '../../../i18n';
import GuestAvatar from '../components/GuestAvatar';

export default function GuestPortalLayout() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const location = useLocation();
  const user = useSelector(selectCurrentUser);
  const [logout, { isLoading }] = useLogoutMutation();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigation = [
    {
      label: t('navigation.guestDashboard'),
      to: '/guest',
      icon: UserRound,
      enabled: true,
    },
    {
      label: t('navigation.myReservations'),
      to: '/guest/reservations',
      icon: CalendarDays,
      enabled: true,
    },
    {
      label: t('navigation.bookNow'),
      to: '/guest/book',
      icon: CalendarDays,
      enabled: true,
    },
    {
      label: t('navigation.myReviews'),
      to: '/guest/reviews',
      icon: Heart,
      enabled: true,
    },
    {
      label: t('navigation.myProfile'),
      to: '/guest/profile',
      icon: UserRound,
      enabled: true,
    },
    {
      label: t('navigation.myPreferences'),
      to: '/guest/preferences',
      icon: Heart,
      enabled: true,
    },
  ];
  const handleLogout = async () => {
    try {
      await logout().unwrap();
    } catch {
      /* local session cleanup still applies */
    } finally {
      dispatch(clearAuth());
      removeRefreshToken();
    }
  };
  return (
    <div className="min-h-screen bg-app-bg text-text">
      <header className="luxury-navigation sticky top-0 z-40 border-b text-white">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-4 px-5 md:px-10">
          <Link
            to="/guest"
            className="shrink-0 font-heading text-xl font-bold tracking-tight text-white md:text-2xl"
          >
            Gethéva
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/guest/profile" aria-label={t('navigation.myProfile')}>
              <GuestAvatar
                user={user}
                className="h-9 w-9 border border-white/30"
                iconSize={17}
              />
            </Link>
            <LanguageSelector variant="dark" />
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="guest-navigation"
              aria-label={
                menuOpen
                  ? t('navigation.closeGuestNavigation')
                  : t('navigation.openGuestNavigation')
              }
              className="rounded-control p-2 text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne motion-reduce:transition-none lg:hidden"
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
          <nav
            id="guest-navigation"
            className={`${menuOpen ? 'block' : 'hidden'} absolute left-0 right-0 top-20 z-20 border-b border-white/15 bg-[#7A1F4D] px-5 py-3 shadow-card lg:static lg:block lg:border-0 lg:p-0 lg:shadow-none`}
            aria-label={t('navigation.guestDashboard')}
          >
            <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
              {navigation.map(({ label, to, icon: Icon, enabled }) =>
                enabled ? (
                  <Link
                    key={label}
                    to={to}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center gap-2 rounded-control px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne motion-reduce:transition-none ${location.pathname === to || (to !== '/guest' && location.pathname.startsWith(`${to}/`)) ? 'bg-white/15 text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'}`}
                  >
                    <Icon size={16} />
                    {label}
                  </Link>
                ) : (
                  <span
                    key={label}
                    title={t('guest.comingSoon')}
                    className="flex items-center gap-2 rounded-control px-3 py-2 text-sm text-white/55 lg:cursor-not-allowed"
                  >
                    <Icon size={16} />
                    {label}
                    <span className="text-xs">{t('guest.comingSoon')}</span>
                  </span>
                ),
              )}
            </div>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-text-muted">{t('guest.signedInAs')}</p>
            <p className="font-medium text-text">
              {user?.firstName || user?.email || t('guest.guest')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-sm font-semibold text-brand hover:underline"
            >
              {t('guest.returnWebsite')}
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-control border border-border bg-white px-3 py-2 text-sm font-semibold text-brand hover:border-brand disabled:opacity-60"
            >
              <LogOut size={16} />
              {isLoading ? t('navigation.signingOut') : t('navigation.signOut')}
            </button>
          </div>
        </div>
        <ScrollReveal>
          <Outlet />
        </ScrollReveal>
      </main>
    </div>
  );
}

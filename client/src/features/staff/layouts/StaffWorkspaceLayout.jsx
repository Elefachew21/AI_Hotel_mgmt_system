import { useState } from 'react';
import {
  BarChart3,
  BedDouble,
  ChevronLeft,
  ClipboardList,
  FileClock,
  Hammer,
  Home,
  LogOut,
  Mail,
  Menu,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useLogoutMutation } from '../../auth/authApi';
import {
  selectCurrentRole,
  selectCurrentUser,
  selectPermissions,
} from '../../auth/authSelectors';
import { clearAuth } from '../../auth/authSlice';
import { removeRefreshToken } from '../../../services/api/tokenStorage';
import LanguageSelector from '../../../components/ui/LanguageSelector';
import { useTranslation } from '../../../i18n';
import ScrollReveal from '../../../components/ui/ScrollReveal';
import GuestAvatar from '../../guest/components/GuestAvatar';

export default function StaffWorkspaceLayout() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const location = useLocation();
  const user = useSelector(selectCurrentUser);
  const role = useSelector(selectCurrentRole);
  const permissions = useSelector(selectPermissions);
  const [logout, { isLoading }] = useLogoutMutation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const groups = [
    {
      label: 'Workspace',
      items: [
        { label: 'Dashboard', to: '/staff', icon: Home },
        {
          label: 'Reservations',
          to: '/staff/reservations',
          icon: ClipboardList,
          permissions: ['reservations:read'],
        },
        {
          label: 'Room Management',
          to: '/staff/rooms',
          icon: BedDouble,
          permissions: ['rooms:read'],
        },
        {
          label: 'Room Types',
          to: '/staff/room-types',
          icon: BedDouble,
          permissions: ['room-types:read'],
        },
        {
          label: 'Bed Types',
          to: '/staff/bed-types',
          icon: BedDouble,
          permissions: ['bed-types:read', 'bed-types:create', 'bed-types:update'],
        },
        {
          label: 'Facilities & Services',
          to: '/staff/content',
          icon: Settings,
          permissions: ['content:manage'],
        },
        {
          label: 'Housekeeping',
          to: '/staff/housekeeping',
          icon: Hammer,
          permissions: [
            'housekeeping:read-all',
            'housekeeping:start',
            'housekeeping:complete',
          ],
        },
        {
          label: 'Restaurant Overview',
          to: '/staff/restaurant',
          icon: Utensils,
          permissions: ['restaurant:manage'],
        },
        {
          label: 'Tables & QR Codes',
          to: '/staff/restaurant/tables',
          icon: Utensils,
          permissions: ['restaurant:manage'],
        },
        {
          label: t('restaurantReservations.title'),
          to: '/staff/restaurant/reservations',
          icon: ClipboardList,
          permissions: ['restaurant:manage', 'restaurant:waiter:serve'],
        },
        {
          label: 'Waiter Assignments',
          to: '/staff/restaurant/waiters',
          icon: Utensils,
          permissions: ['restaurant:manage'],
        },
        {
          label: 'Recipe Management',
          to: '/staff/restaurant/recipes',
          icon: Utensils,
          permissions: ['restaurant:manage', 'inventory:items:update'],
        },
        {
          label: 'Kitchen / KOT',
          to: '/staff/kitchen',
          icon: Utensils,
          permissions: ['kitchen:kots:read'],
        },
        {
          label: 'Waiter Workspace',
          to: '/staff/waiter',
          icon: Utensils,
          permissions: ['restaurant:waiter:serve'],
        },
        { label: 'Customers', icon: Users, permissions: ['customers:read'] },
        {
          label: 'Payments & Folios',
          to: '/staff/finance',
          icon: Receipt,
          permissions: ['payments:create', 'folios:read'],
        },
        {
          label: 'Inventory',
          icon: Package,
          permissions: ['inventory:items:read'],
        },
        {
          label: 'Maintenance',
          to: '/staff/maintenance',
          icon: Hammer,
          permissions: ['maintenance:read'],
        },
      ],
    },
    {
      label: 'Administration',
      items: [
        {
          label: 'Users & Staff',
          to: '/staff/users',
          icon: Users,
          permissions: ['users:read'],
        },
        {
          label: 'Roles & Permissions',
          to: '/staff/roles',
          icon: ShieldCheck,
          permissions: ['roles:read'],
        },
        {
          label: 'Staff Creation Policies',
          to: '/staff/staff-creation-policies',
          icon: UserCog,
          role: 'SUPER_ADMIN',
        },
        { label: 'Operational Settings', icon: Settings },
        {
          label: 'Audit History',
          to: '/staff/audit',
          icon: FileClock,
          permissions: ['audit:read'],
        },
      ],
    },
    {
      label: 'My Account',
      items: [
        { label: 'My Profile', icon: UserCog },
        { label: 'My Preferences', icon: Settings },
      ],
    },
  ];
  groups[0].items.splice(2, 0, {
    label: 'Group Reservations',
    to: '/staff/group-reservations',
    icon: Users,
    permissions: ['group-reservations:read'],
  });
  groups[0].items.splice(
    3,
    0,
    {
      label: 'Reports Overview',
      to: '/staff/reports',
      icon: BarChart3,
      permissions: ['folios:read', 'inventory:items:read'],
    },
    {
      label: 'Revenue Reports',
      to: '/staff/reports/revenue',
      icon: BarChart3,
      permissions: ['folios:read', 'payments:create'],
    },
    {
      label: 'Inventory Reports',
      to: '/staff/reports/inventory',
      icon: Package,
      permissions: ['inventory:items:read', 'inventory:movements:read'],
    },
    {
      label: 'Sentiment Reports',
      to: '/staff/reports/sentiment',
      icon: BarChart3,
      permissions: ['reports:sentiment:read'],
    },
  );
  groups[0].items.splice(
    3,
    0,
    {
      label: 'Guest Inquiries',
      to: '/staff/inquiries',
      icon: Mail,
      permissions: ['inquiries:read'],
    },
    {
      label: 'Review Moderation',
      to: '/staff/reviews',
      icon: FileClock,
      permissions: ['reviews:moderate'],
    },
  );
  groups[0].items
    .find((item) => item.label === 'Waiter Workspace')
    .permissions.push('restaurant:manage');
  groups[0].items.find(
    (item) => item.label === 'Waiter Assignments',
  ).permissions = ['restaurant:waiters:assign'];
  groups[1].items.splice(3, 0, {
    label: 'Delegation Policies',
    to: '/staff/delegation-policies',
    icon: ShieldCheck,
    permissions: ['roles:manage-permissions'],
  });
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
  const isVisible = (item) => {
    if (item.label === 'Inventory' && !item.to) item.to = '/staff/inventory';
    if (item.label === 'Customers' && !item.to) item.to = '/staff/customers';
    if (item.label === 'Operational Settings' && !item.to)
      item.to = '/staff/settings';
    if (item.label === 'My Profile' && !item.to) item.to = '/staff/profile';
    if (item.label === 'My Preferences' && !item.to)
      item.to = '/staff/preferences';
    if (
      item.label === 'Operational Settings' &&
      role?.name !== 'SUPER_ADMIN' &&
      !permissions.includes('settings:read')
    )
      return false;
    return item.role
      ? role?.name === item.role
      : !item.permissions?.length ||
          role?.name === 'SUPER_ADMIN' ||
          item.permissions.some((permission) =>
            permissions.includes(permission),
          );
  };
  const pageTitle =
    location.pathname === '/staff'
      ? t('navigation.home')
      : groups
          .flatMap((group) => group.items)
          .find((item) => item.to === location.pathname)?.label ||
        t('navigation.staffWorkspace');
  return (
    <div className="min-h-screen bg-app-bg text-text">
      {sidebarOpen && (
        <button
          type="button"
          aria-label={t('navigation.closeStaffNavigation')}
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-deep-plum/30 md:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/10 bg-[#4A102D] shadow-[4px_0_18px_rgba(74,16,45,0.28)] transition-[transform,width] duration-250 motion-reduce:transition-none md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'md:w-20' : ''}`}
      >
        <div className="flex h-20 items-center justify-between border-b border-white/10 px-5">
          <Link
            to="/"
            className={`font-heading font-bold text-white ${collapsed ? 'md:hidden' : 'text-xl'}`}
          >
            Gethéva
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label={t('navigation.closeStaffNavigation')}
            className="rounded-control p-2 text-champagne transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-deep-plum motion-reduce:transition-none md:hidden"
          >
            <X size={20} />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={
              collapsed
                ? t('navigation.expandStaffNavigation')
                : t('navigation.collapseStaffNavigation')
            }
            className="hidden rounded-control p-2 text-champagne transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-deep-plum motion-reduce:transition-none md:block"
          >
            <ChevronLeft className={collapsed ? 'rotate-180' : ''} size={19} />
          </button>
        </div>
        <nav
          className="flex-1 overflow-y-auto px-3 py-5"
          aria-label={t('navigation.staffWorkspace')}
        >
          {groups.map((group) => (
            <div key={group.label} className="mb-6">
              <p
                className={`mb-2 px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-champagne/75 ${collapsed ? 'md:hidden' : ''}`}
              >
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.filter(isVisible).map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.to &&
                    (location.pathname === item.to ||
                      (item.to !== '/' &&
                        location.pathname.startsWith(`${item.to}/`)));
                  return item.to ? (
                    <Link
                      key={item.label}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center gap-3 rounded-control border-l-4 px-3 py-2.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-deep-plum motion-reduce:transition-none ${active ? 'border-champagne bg-champagne text-deep-plum shadow-sm' : 'border-transparent text-white/85 hover:bg-[#8B3A5C] hover:text-white'} ${collapsed ? 'md:justify-center' : ''}`}
                    >
                      <Icon size={18} />
                      <span className={collapsed ? 'md:hidden' : ''}>
                        {item.label}
                      </span>
                    </Link>
                  ) : (
                    <span
                      key={item.label}
                      title={t('guest.comingSoon')}
                      className={`flex cursor-not-allowed items-center gap-3 rounded-control px-3 py-2.5 text-sm text-white/45 opacity-75 ${collapsed ? 'md:justify-center' : ''}`}
                    >
                      <Icon size={18} />
                      <span className={collapsed ? 'md:hidden' : ''}>
                        {item.label}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div
          className={`border-t border-white/10 p-3 ${collapsed ? 'md:flex md:justify-center' : ''}`}
        >
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoading}
            title={collapsed ? t('navigation.signOut') : undefined}
            className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-sm font-semibold text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-deep-plum disabled:opacity-60 motion-reduce:transition-none"
          >
            <LogOut size={18} />
            <span className={collapsed ? 'md:hidden' : ''}>
              {isLoading ? t('navigation.signingOut') : t('navigation.signOut')}
            </span>
          </button>
        </div>
      </aside>
      <div
        className={`min-h-screen transition-[padding] duration-250 motion-reduce:transition-none md:pl-72 ${collapsed ? 'md:pl-20' : ''}`}
      >
        <header className="sticky top-0 z-20 flex min-h-20 items-center justify-between border-b border-white/15 bg-[#7A1F4D] px-5 text-white shadow-[0_2px_12px_rgba(74,35,90,0.18)] backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t('navigation.openStaffNavigation')}
              className="rounded-control p-2 text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-brand motion-reduce:transition-none md:hidden"
            >
              <Menu size={21} />
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-champagne">
                {t('navigation.staffWorkspace')}
              </p>
              <h1 className="font-heading text-lg font-bold text-white">
                {pageTitle}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSelector variant="dark" />
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((open) => !open)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="flex items-center gap-3 rounded-control p-1.5 text-left text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-brand motion-reduce:transition-none"
              >
                <span className="hidden text-right sm:block">
                  <span className="block text-sm font-semibold text-white">
                    {user?.firstName || t('staff.teamMember')}
                  </span>
                  <span className="block text-xs text-white/75">
                    {role?.name || t('staff.roleUnavailable')}
                  </span>
                </span>
                <GuestAvatar user={user} className="h-9 w-9 border border-white/25 bg-white/15 text-white" iconSize={18} />
              </button>
              {profileOpen && (
                <div
                  className="absolute right-0 top-12 z-30 w-56 rounded-card border border-border bg-white p-3 text-text shadow-dropdown"
                  role="menu"
                >
                  <p className="px-2 py-1 text-xs text-text-muted">
                    {user?.email || t('staff.teamMember')}
                  </p>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoading}
                    className="mt-2 flex w-full items-center gap-2 rounded-control px-2 py-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60 motion-reduce:transition-none"
                    role="menuitem"
                  >
                    <LogOut size={16} />
                    {isLoading
                      ? t('navigation.signingOut')
                      : t('navigation.signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-5 md:p-8">
          <ScrollReveal>
            <Outlet />
          </ScrollReveal>
        </main>
      </div>
    </div>
  );
}

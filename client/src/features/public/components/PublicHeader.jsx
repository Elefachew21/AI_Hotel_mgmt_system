import { useState } from 'react'
import { LogIn, Menu, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import LanguageSelector from '../../../components/ui/LanguageSelector'
import { useTranslation } from '../../../i18n'
import { selectCurrentRole, selectIsAuthenticated } from '../../auth/authSelectors'

export default function PublicHeader() {
  const { t } = useTranslation()
  const location = useLocation()
  const isAuthenticated = useSelector(selectIsAuthenticated)
  const role = useSelector(selectCurrentRole)
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)
  const accountPath = !isAuthenticated ? '/login' : role?.name === 'GUEST' ? '/guest' : '/staff'
  const links = [
    { label: t('public.home'), to: '/' },
    { label: t('public.about'), to: '/about' },
    { label: t('public.rooms'), to: '/rooms' },
    { label: t('public.restaurant'), to: '/restaurant' },
    { label: t('public.contact'), to: '/contact' },
    { label: t('public.reviews'), to: '/reviews' },
  ]
  const linkClass = (to) => `rounded-control px-2.5 py-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne motion-reduce:transition-none ${location.pathname === to ? 'text-champagne' : 'text-white/85 hover:bg-white/10 hover:text-white'}`
  return <header className="luxury-navigation sticky top-0 z-40 border-b text-white">
    <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-4 px-5 md:px-10">
      <Link to="/" onClick={closeMenu} className="shrink-0 font-heading text-xl font-bold tracking-tight text-white md:text-2xl">Gethéva</Link>
      <nav className="hidden items-center gap-1 text-sm font-medium lg:flex" aria-label={t('public.primaryNavigation')}>
        {links.map((link) => <Link key={link.to} to={link.to} className={`${linkClass(link.to)} ${location.pathname === link.to ? 'border-b-2 border-champagne' : ''}`}>{link.label}</Link>)}
        <LanguageSelector variant="dark" />
        <Link to={accountPath} className="ml-1 inline-flex items-center gap-2 rounded-control px-3 py-2 text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne motion-reduce:transition-none"><LogIn size={16} />{t('public.account')}</Link>
        <Link to="/book" className="ml-1 rounded-control bg-champagne px-4 py-2.5 font-semibold text-deep-plum transition-colors hover:bg-champagne-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none">{t('public.bookNow')}</Link>
      </nav>
      <div className="flex items-center gap-2 lg:hidden"><LanguageSelector variant="dark" /><button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="public-mobile-navigation" aria-label={menuOpen ? t('public.closeMenu') : t('public.openMenu')} className="rounded-control p-2 text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne motion-reduce:transition-none">{menuOpen ? <X size={22} /> : <Menu size={22} />}</button></div>
    </div>
    {menuOpen && <nav id="public-mobile-navigation" className="luxury-navigation border-t px-5 py-3 shadow-card lg:hidden" aria-label={t('public.mobileNavigation')}><div className="flex flex-col gap-1">{links.map((link) => <Link key={link.to} to={link.to} onClick={closeMenu} className={`${linkClass(link.to)} block`}>{link.label}</Link>)}<Link to={accountPath} onClick={closeMenu} className="mt-1 flex items-center gap-2 rounded-control px-2.5 py-2 font-semibold text-white/90 hover:bg-white/10"><LogIn size={16} />{t('public.account')}</Link><Link to="/book" onClick={closeMenu} className="mt-1 block rounded-control bg-champagne px-3 py-2 font-semibold text-deep-plum">{t('public.bookNow')}</Link></div></nav>}
  </header>
}

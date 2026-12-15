import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from '../../../i18n'

export default function PublicFooter() {
  const { t } = useTranslation()
  return <footer className="public-footer"><div className="public-footer-inner"><div><p className="public-footer-mark">Gethéva</p><p className="public-footer-copy">{t('public.footerWelcome')}</p></div><div className="public-footer-links"><div><p className="public-footer-label">{t('public.explore')}</p><Link to="/rooms" className="public-footer-link">{t('public.rooms')}</Link><Link to="/restaurant" className="public-footer-link">{t('public.restaurant')}</Link><Link to="/about" className="public-footer-link">{t('public.about')}</Link></div><div><p className="public-footer-label">{t('public.contact')}</p><Link to="/contact" className="public-footer-link">{t('public.contact')}</Link><Link to="/reviews" className="public-footer-link">{t('public.reviews')}</Link><Link to="/login" className="public-footer-link">{t('public.account')} <ArrowUpRight size={13} /></Link></div></div></div><div className="public-footer-meta"><span>{t('public.hotel')}</span><span>© {new Date().getFullYear()} Gethéva</span></div></footer>
}

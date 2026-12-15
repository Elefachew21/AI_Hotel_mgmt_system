import { Link } from 'react-router-dom'
import { useTranslation } from '../../../i18n'

export default function GuestUnavailablePage() {
  const { t } = useTranslation()
  return <section className="rounded-card border border-border bg-white p-8 text-center shadow-card"><h1 className="font-heading text-3xl font-bold text-brand">{t('guest.comingSoon')}</h1><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-text-secondary">{t('guest.sectionUnavailable')}</p><Link to="/guest" className="mt-6 inline-flex rounded-control bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-dark">{t('guest.backDashboard')}</Link></section>
}

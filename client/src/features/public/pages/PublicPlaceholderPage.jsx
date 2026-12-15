import { Link, useLocation } from 'react-router-dom'
import PublicHeader from '../components/PublicHeader'
import { useTranslation } from '../../../i18n'

export default function PublicPlaceholderPage() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const section = pathname.split('/').filter(Boolean).at(-1)
  const title = t(`publicSections.${section}.title`)
  const description = t(`publicSections.${section}.description`)

  return <main className="min-h-screen bg-app-bg text-text"><PublicHeader /><section className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center px-5 py-16 text-center md:px-10"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('publicSections.eyebrow')}</p><h1 className="mt-3 font-heading text-4xl font-bold text-brand md:text-5xl">{title}</h1><p className="mt-5 max-w-xl text-base leading-7 text-text-secondary">{description}</p><Link to="/" className="mt-8 rounded-control bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2">{t('publicSections.returnHome')}</Link></section></main>
}

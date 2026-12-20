import { Link } from 'react-router-dom'
import { useTranslation } from '../../../i18n'

export default function PublicNotFoundPage() {
  const { t } = useTranslation()

  return (
    <main className="flex min-h-screen items-center justify-center bg-app-bg px-5 py-16 text-center text-text">
      <section className="max-w-xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">404</p>
        <h1 className="mt-3 font-heading text-4xl font-bold text-brand md:text-5xl">{t('seo.notFoundTitle')}</h1>
        <p className="mt-5 text-base leading-7 text-text-secondary">{t('seo.notFoundDescription')}</p>
        <Link to="/" className="mt-8 inline-flex rounded-control bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark">
          {t('seo.returnHome')}
        </Link>
      </section>
    </main>
  )
}

import { Bell, Languages } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from '../../i18n'
import { useListPendingAlternativePaymentsQuery } from '../../features/finance/financeApi'

export default function LanguageSelector({ variant = 'light' }) {
  const { language, setLanguage, t } = useTranslation()
  const dark = variant === 'dark'
  const { data } = useListPendingAlternativePaymentsQuery(undefined, { skip: !dark, pollingInterval: 15000, refetchOnFocus: true })
  const pendingCount = data?.data?.payments?.length || 0
  return (
    <div className="flex items-center gap-2">
      {dark && <Link to="/staff/finance/payment-verification" className="relative inline-flex items-center gap-1 rounded-control border border-white/30 bg-white/10 px-2.5 py-2 text-sm font-semibold text-white hover:border-champagne" aria-label={`Pending payment verification${pendingCount ? `: ${pendingCount}` : ''}`} title="Pending payment verification"><Bell size={16} aria-hidden="true" />{pendingCount > 0 && <span className="min-w-5 rounded-full bg-champagne px-1.5 text-center text-xs font-bold text-deep-plum">{pendingCount > 99 ? '99+' : pendingCount}</span>}</Link>}
      <label className={`inline-flex items-center gap-2 rounded-control border px-2.5 py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${dark ? 'border-white/30 bg-white/10 text-white focus-within:border-champagne focus-within:ring-2 focus-within:ring-champagne/30' : 'border-border bg-white text-brand focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15'}`}><Languages size={16} aria-hidden="true" /><span className="sr-only">{t('language.select')}</span><select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t('language.select')} className={`cursor-pointer bg-transparent text-sm font-semibold outline-none ${dark ? 'text-white [color-scheme:dark]' : 'text-brand'}`}><option value="en">{t('language.english')}</option><option value="am">{t('language.amharic')}</option></select></label>
    </div>
  )
}

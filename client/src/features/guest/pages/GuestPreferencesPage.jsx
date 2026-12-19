import { useEffect, useState } from 'react'
import { Check, Heart } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import { useGetGuestPreferencesQuery, useUpdateGuestPreferencesMutation } from '../guestPreferencesApi'

export default function GuestPreferencesPage() {
  const { t, setLanguage } = useTranslation()
  const { data, isLoading, isError, refetch } = useGetGuestPreferencesQuery()
  const [update, updateState] = useUpdateGuestPreferencesMutation()
  const [values, setValues] = useState({ language: 'en', emailNotifications: true })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    // The query result is external state; hydrate the editable form once it arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (data?.data?.preferences) setValues(data.data.preferences)
  }, [data])

  const submit = async (event) => {
    event.preventDefault(); setMessage(''); setError('')
    try {
      await update(values).unwrap()
      setLanguage(values.language)
      setMessage(t('guestPreferences.saved'))
    } catch (requestError) { setError(requestError?.data?.message || t('guestPreferences.saveError')) }
  }

  if (isLoading) return <section className="rounded-card border border-border bg-white p-6 shadow-card" role="status"><p className="text-sm text-text-muted">{t('guestPreferences.loading')}</p></section>
  if (isError) return <section className="rounded-card border border-danger/20 bg-danger-soft p-6 shadow-card" role="alert"><p className="text-sm text-danger">{t('guestPreferences.error')}</p><button type="button" onClick={refetch} className="mt-4 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">{t('guestPreferences.tryAgain')}</button></section>
  return <div className="space-y-6"><header><p className="text-sm font-semibold uppercase tracking-wide text-champagne-dark">{t('guest.dashboard')}</p><h1 className="mt-1 font-heading text-3xl font-bold text-brand">{t('guest.preferences')}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">{t('guestPreferences.description')}</p></header><form onSubmit={submit} className="rounded-card border border-border bg-white p-6 shadow-card md:p-8"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><Heart size={22} /></div><h2 className="font-heading text-xl font-bold text-text">{t('guestPreferences.settings')}</h2></div><label className="mt-6 block max-w-sm"><span className="mb-1 block text-sm font-semibold text-text">{t('guestPreferences.language')}</span><select value={values.language} onChange={(event) => setValues({ ...values, language: event.target.value })} disabled={updateState.isLoading} className="w-full rounded-control border border-border bg-white px-3 py-2.5"><option value="en">{t('language.english')}</option><option value="am">{t('language.amharic')}</option></select></label><label className="mt-6 flex items-start gap-3 text-sm text-text"><input type="checkbox" checked={values.emailNotifications} onChange={(event) => setValues({ ...values, emailNotifications: event.target.checked })} disabled={updateState.isLoading} className="mt-1" /><span><span className="font-semibold">{t('guestPreferences.emailNotifications')}</span><span className="mt-1 block text-text-secondary">{t('guestPreferences.emailNotificationsHelp')}</span></span></label>{(message || error) && <p className={`mt-5 rounded-control p-3 text-sm ${error ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success-dark'}`} role={error ? 'alert' : 'status'}>{message || error}</p>}<div className="mt-6 flex justify-end"><button type="submit" disabled={updateState.isLoading} className="inline-flex items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Check size={16} />{updateState.isLoading ? t('guestPreferences.saving') : t('guestPreferences.save')}</button></div></form></div>
}

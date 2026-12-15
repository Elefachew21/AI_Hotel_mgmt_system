import { useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useVerifyEmailMutation } from '../authApi'
import { useTranslation } from '../../../i18n'

export default function VerifyEmailPage() {
  const { t } = useTranslation(); const [params] = useSearchParams(); const location = useLocation(); const [verify, { isLoading }] = useVerifyEmailMutation(); const [message, setMessage] = useState(''); const [error, setError] = useState('')
  const schema = useMemo(() => z.object({ email: z.string().email(t('auth.invalidEmail')), code: z.string().regex(/^\d{6}$/, t('auth.codeLength')) }), [t])
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: params.get('email') || '', code: '' } })
  const onSubmit = async (values) => { setError(''); try { const result = await verify(values).unwrap(); setMessage(result.message || t('auth.verified')) } catch { setError(t('auth.verificationFailed')) } }
  return <main className="flex min-h-screen items-center justify-center bg-app-bg px-4"><section className="w-full max-w-md rounded-2xl border border-border bg-white p-8 shadow-card"><h1 className="text-2xl font-bold text-brand">{t('auth.verifyTitle')}</h1><p className="mt-2 text-sm text-text-muted">{t('auth.verifyDescription')}</p><form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4"><div><label htmlFor="email" className="mb-1.5 block text-sm font-medium">{t('auth.email')}</label><input id="email" type="email" {...register('email')} className="w-full rounded-control border border-border px-3 py-2.5" />{errors.email && <p className="mt-1 text-xs text-danger" role="alert">{errors.email.message}</p>}</div><div><label htmlFor="code" className="mb-1.5 block text-sm font-medium">{t('auth.verificationCode')}</label><input id="code" inputMode="numeric" maxLength={6} {...register('code')} className="w-full rounded-control border border-border px-3 py-2.5" />{errors.code && <p className="mt-1 text-xs text-danger" role="alert">{errors.code.message}</p>}</div>{(message || error) && <p className={`rounded-control px-3 py-2 text-sm ${message ? 'bg-success-soft text-success-dark' : 'bg-danger-soft text-danger'}`} role="alert">{message || error}</p>}<button disabled={isLoading} className="w-full rounded-control bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">{isLoading ? t('auth.verifying') : t('auth.verifyEmail')}</button></form><Link className="mt-5 block text-center text-sm font-semibold text-brand" to="/login" state={{ from: location.state?.from }}>{t('auth.returnSignIn')}</Link></section></main>
}

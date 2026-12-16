import { useMemo, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLoginMutation, useLazyGetMeQuery } from '../authApi'
import { setCredentials, setProfile, clearAuth } from '../authSlice'
import { selectCurrentRole, selectIsAuthenticated, selectPermissions } from '../authSelectors'
import { setRefreshToken } from '../../../services/api/tokenStorage'
import { useTranslation } from '../../../i18n'
import { canAccessStaffPath, getStaffLandingPath } from '../workspaceRouting'

const canReturnToDestination = (path, roleName, permissions = []) => {
  const role = String(roleName || '').trim().toUpperCase()
  if (!path || path === '/login' || path === '/register') return false
  if (path === '/guest' || path.startsWith('/guest/')) return role === 'GUEST'
  if (path === '/book' || path.startsWith('/book/')) return role === 'GUEST'
  if (path === '/payment/chapa/return') return role === 'GUEST'
  if (path.startsWith('/staff/staff-creation-policies')) return role === 'SUPER_ADMIN'
  if (path.startsWith('/staff')) return canAccessStaffPath(path, role, permissions)
  return false
}

const defaultDestinationForRole = (roleName, permissions = []) => String(roleName || '').trim().toUpperCase() === 'GUEST' ? '/guest' : getStaffLandingPath(roleName, permissions)

export default function LoginPage() {
  const { t } = useTranslation(); const dispatch = useDispatch(); const navigate = useNavigate(); const location = useLocation(); const isAuthenticated = useSelector(selectIsAuthenticated); const currentRole = useSelector(selectCurrentRole); const permissions = useSelector(selectPermissions); const [login, { isLoading }] = useLoginMutation(); const [getMe] = useLazyGetMeQuery(); const [serverError, setServerError] = useState(''); const [showPassword, setShowPassword] = useState(false)
  const schema = useMemo(() => z.object({ email: z.string().trim().email(t('auth.invalidEmail')), password: z.string().min(1, t('auth.requiredPassword')) }), [t])
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  if (isAuthenticated) { const roleName = String(currentRole?.name || '').trim().toUpperCase(); return <Navigate to={roleName === 'GUEST' ? '/guest' : roleName ? getStaffLandingPath(roleName, permissions) : '/forbidden'} replace /> }
  const onSubmit = async (values) => { setServerError(''); try { const response = await login(values).unwrap(); const result = response.data; dispatch(setCredentials({ accessToken: result.accessToken, user: result.user })); setRefreshToken(result.refreshToken); const profileResponse = await getMe().unwrap(); dispatch(setProfile(profileResponse.data)); const profile = profileResponse.data; const roleName = profile?.role?.name || result.user?.role; if (!roleName) { dispatch(clearAuth()); setRefreshToken(null); setServerError(t('auth.roleMissing')); return }; const from = location.state?.from; const destination = canReturnToDestination(from?.pathname, roleName, profile?.permissions) ? `${from.pathname}${from.search || ''}${from.hash || ''}` : defaultDestinationForRole(roleName, profile?.permissions); navigate(destination, { replace: true }) } catch (error) { const status = error?.status; const message = status === 401 ? t('auth.invalidCredentials') : status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR' || Number(status) >= 500 ? t('auth.serverUnavailable') : t('auth.loginFailed'); dispatch(clearAuth()); if (status === 401) setRefreshToken(null); setServerError(message) } }
  return <main className="flex min-h-screen items-center justify-center bg-app-bg px-4 py-10"><section className="auth-card w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-card"><div className="mb-8 text-center"><h1 className="text-3xl font-bold tracking-tight text-brand">Gethéva</h1><p className="mt-2 text-sm text-text-muted">{t('auth.system')}</p><h2 className="mt-8 text-xl font-semibold text-text">{t('auth.welcomeBack')}</h2><p className="mt-2 text-sm text-text-muted">{t('auth.loginDescription')}</p></div><form onSubmit={handleSubmit(onSubmit)} className="space-y-5"><div><label htmlFor="email" className="mb-2 block text-sm font-medium text-text">{t('auth.email')}</label><input id="email" type="email" autoComplete="username" placeholder={t('auth.emailPlaceholder')} {...register('email')} aria-invalid={Boolean(errors.email)} className="w-full rounded-control border border-border bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15" />{errors.email && <p className="mt-1 text-sm text-danger" role="alert">{errors.email.message}</p>}</div><div><label htmlFor="password" className="mb-2 block text-sm font-medium text-text">{t('auth.password')}</label><div className="relative"><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder={t('auth.passwordPlaceholder')} {...register('password')} aria-invalid={Boolean(errors.password)} className="w-full rounded-control border border-border bg-white px-4 py-3 pr-11 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{errors.password && <p className="mt-1 text-sm text-danger" role="alert">{errors.password.message}</p>}</div><Link className="-mt-2 block text-right text-sm font-semibold text-brand hover:underline" to="/forgot-password">{t('auth.forgotPassword')}</Link>{serverError && <p className="rounded-control bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">{serverError}</p>}<button type="submit" disabled={isLoading} className="w-full rounded-control bg-brand px-4 py-3 font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? t('auth.signingIn') : t('auth.signIn')}</button></form><p className="mt-6 text-center text-sm text-text-muted">{t('auth.needAccount')} <Link className="font-semibold text-brand hover:underline" to="/register" state={{ from: location.state?.from || location }}>{t('auth.createGuest')}</Link></p><p className="mt-8 text-center text-xs text-text-muted">{t('auth.footer')}</p></section></main>
}

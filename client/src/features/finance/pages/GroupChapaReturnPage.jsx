import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLazyGetGroupChapaReturnStatusQuery } from '../financeApi'
import { useGetGroupBillingSummaryQuery } from '../../reservations/reservationApi'

const MAX_CHECKS = 12
const WAIT_MS = 5000
const referenceFrom = (params) => params.get('trx_ref') || params.get('tx_ref') || params.get('merchant_reference') || params.get('reference') || ''
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export default function GroupChapaReturnPage() {
  const [params] = useSearchParams()
  const reference = referenceFrom(params)
  const { isInitializing, isAuthenticated } = useSelector((state) => state.auth)
  const [trigger] = useLazyGetGroupChapaReturnStatusQuery()
  const [state, setState] = useState(reference ? 'waitingForAuth' : 'missing')
  const [data, setData] = useState(null)
  const [checks, setChecks] = useState(0)
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    if (!reference) return undefined
    if (isInitializing) return undefined
    if (!isAuthenticated) return undefined

    let cancelled = false
    const verify = async () => {
      for (let count = 0; count < MAX_CHECKS && !cancelled; count += 1) {
        setChecks(count + 1)
        try {
          const response = await trigger(reference, false).unwrap()
          if (cancelled) return
          const result = response?.data || null
          setData(result)
          if (result?.status === 'SUCCESS') { setState('success'); return }
          if (result?.status && result.status !== 'PENDING') { setState('failed'); return }
          setState('pending')
        } catch (error) {
          if (cancelled) return
          if (error?.status === 404) setState('notFound')
          else if (error?.status === 401 || error?.status === 403) { setState('auth'); return }
          else setState('pending')
          if (error?.status === 404) return
        }
        if (count < MAX_CHECKS - 1) await sleep(WAIT_MS)
      }
      if (!cancelled) setState('temporary')
    }
    verify()
    return () => { cancelled = true }
  }, [isAuthenticated, isInitializing, reference, retryNonce, trigger])

  const groupId = data?.groupId
  const { data: billing, refetch: refetchBilling } = useGetGroupBillingSummaryQuery(groupId, { skip: !groupId || state !== 'success' })
  useEffect(() => {
    if (state === 'success' && groupId) refetchBilling()
  }, [groupId, refetchBilling, state])
  const authRequired = Boolean(reference && !isInitializing && !isAuthenticated)
  if (state === 'auth' || authRequired) return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card"><CircleAlert className="mx-auto text-danger" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">Staff sign-in required</h1><p className="mt-3 text-sm text-text-secondary">Your staff session is missing or expired. Sign in again to verify this group payment. The payment remains pending until the server confirms it.</p><Link to="/login" className="mt-6 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Sign in</Link></section></main>
  const returnToGroup = groupId ? `/staff/group-reservations/${groupId}` : '/staff/group-reservations'
  const attempt = data?.paymentAttempt
  const isWaiting = state === 'waitingForAuth' || state === 'verifying' || state === 'pending'

  return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card">
    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">Group payment</p>
    {isWaiting && <><LoaderCircle className="mx-auto mt-6 animate-spin text-brand motion-reduce:animate-none" size={36} /><h1 className="mt-5 font-heading text-2xl font-bold text-brand">{state === 'waitingForAuth' ? 'Restoring your session' : state === 'pending' ? 'Payment is still being confirmed' : 'Verifying your payment'}</h1><p className="mt-3 text-sm text-text-secondary">{state === 'waitingForAuth' ? 'Please wait while your staff session is restored.' : 'We are checking the payment with Chapa. This page will show success only after server verification.'}</p></>}
    {state === 'success' && <><CheckCircle2 className="mx-auto mt-6 text-success" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-success-dark">Payment confirmed</h1><p className="mt-3 text-sm text-text-secondary">The master folio has been updated with the verified payment.</p>{attempt && <p className="mt-2 text-sm text-text-secondary">{attempt.amount} {attempt.currency} · {attempt.chapaReference || attempt.merchantReference}</p>}{billing?.data?.masterFolio?.totals && <p className="mt-2 font-semibold text-text-secondary">Outstanding balance: {Number(billing.data.masterFolio.totals.balanceDue || 0).toFixed(2)} ETB</p>}</>}
    {['failed', 'notFound', 'temporary', 'missing'].includes(state) && <><CircleAlert className="mx-auto mt-6 text-danger" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{state === 'notFound' ? 'Payment not found' : state === 'missing' ? 'Payment reference missing' : state === 'temporary' ? 'Verification is unavailable' : 'Payment was not completed'}</h1><p className="mt-3 text-sm text-text-secondary">{state === 'temporary' ? `Please review the group billing page and retry verification if needed. (${checks}/${MAX_CHECKS})` : 'No payment is marked successful until the backend verifies it.'}</p>{state === 'temporary' && <button type="button" onClick={() => { setChecks(0); setState('verifying'); setRetryNonce((value) => value + 1) }} className="mt-4 rounded-control border border-brand/30 px-4 py-2.5 text-sm font-semibold text-brand">Retry verification</button>}</>}
    <Link to={returnToGroup} className="mt-7 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Return to group billing</Link>
  </section></main>
}

import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLazyGetStaffChapaReturnStatusQuery } from '../financeApi'

const MAX_CHECKS = 12
const WAIT_MS = 5000
const referenceFrom = (params) => params.get('trx_ref') || params.get('tx_ref') || params.get('merchant_reference') || params.get('reference') || ''
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export default function StaffChapaReturnPage() {
  const [params] = useSearchParams()
  const reference = referenceFrom(params)
  const { isInitializing, isAuthenticated } = useSelector((state) => state.auth)
  const [trigger] = useLazyGetStaffChapaReturnStatusQuery()
  const [state, setState] = useState(reference ? 'waitingForAuth' : 'missing')
  const [result, setResult] = useState(null)
  const [checks, setChecks] = useState(0)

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
          const data = response?.data || null
          setResult(data)
          if (data?.status === 'SUCCESS') { setState('success'); return }
          if (data?.status && data.status !== 'PENDING') { setState('failed'); return }
          setState('pending')
        } catch (error) {
          if (cancelled) return
          if (error?.status === 404) { setState('notFound'); return }
          if (error?.status === 401 || error?.status === 403) { setState('auth'); return }
          setState('temporary')
        }
        if (count < MAX_CHECKS - 1) await sleep(WAIT_MS)
      }
      if (!cancelled) setState('temporary')
    }
    verify()
    return () => { cancelled = true }
  }, [isAuthenticated, isInitializing, reference, trigger])

  const authRequired = Boolean(reference && !isInitializing && !isAuthenticated)
  if (state === 'auth' || authRequired) return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card"><CircleAlert className="mx-auto text-danger" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">Staff sign-in required</h1><p className="mt-3 text-sm text-text-secondary">Your staff session is missing or expired. Sign in again to verify this payment. The payment remains pending until the server confirms it.</p><Link to="/login" className="mt-6 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Sign in</Link></section></main>

  const waiting = state === 'waitingForAuth' || state === 'verifying' || state === 'pending'
  return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">Staff folio payment</p>{waiting && <><LoaderCircle className="mx-auto mt-6 animate-spin text-brand motion-reduce:animate-none" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-brand">{state === 'pending' ? 'Payment is still being confirmed' : 'Verifying your payment'}</h1><p className="mt-3 text-sm text-text-secondary">We are checking the payment with Chapa. Success is shown only after server-side verification.</p></>}{state === 'success' && <><CheckCircle2 className="mx-auto mt-6 text-success" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-success-dark">Payment successful</h1><p className="mt-3 text-sm text-text-secondary">The payment has been posted to the Folio.</p>{result?.paymentAttempt && <p className="mt-2 text-sm text-text-secondary">{Number(result.paymentAttempt.amount).toLocaleString()} {result.paymentAttempt.currency} · {result.paymentAttempt.chapaReference || result.paymentAttempt.merchantReference}</p>}{result?.totals && <p className="mt-2 font-semibold text-text-secondary">Outstanding balance: {Number(result.totals.balanceDue || 0).toFixed(2)} ETB</p>}</>}{['failed', 'notFound', 'temporary', 'missing'].includes(state) && <><CircleAlert className="mx-auto mt-6 text-danger" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{state === 'notFound' ? 'Payment reference not found' : state === 'missing' ? 'Payment reference missing' : state === 'temporary' ? 'Verification temporarily unavailable' : 'Payment was not confirmed'}</h1><p className="mt-3 text-sm text-text-secondary">{state === 'temporary' ? `Please return to Payments and review the Folio. You can retry verification shortly. (${checks}/${MAX_CHECKS})` : 'The Folio was not marked paid unless the backend confirmed the payment.'}</p></>}{result?.folio?.reservation && <Link to={`/staff/finance?reservation=${result.folio.reservation}`} className="mt-7 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Return to Folio</Link>}{!result?.folio?.reservation && <Link to="/staff/finance" className="mt-7 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Return to Payments & Folios</Link>}</section></main>
}

import { useEffect, useState } from 'react'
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
  const [trigger] = useLazyGetGroupChapaReturnStatusQuery()
  const [state, setState] = useState(reference ? 'verifying' : 'missing')
  const [data, setData] = useState(null)
  const [checks, setChecks] = useState(0)

  useEffect(() => {
    if (!reference) return undefined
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
          setState(error?.status === 404 ? 'notFound' : 'temporary')
          if (error?.status === 404) return
        }
        if (count < MAX_CHECKS - 1) await sleep(WAIT_MS)
      }
      if (!cancelled) setState('temporary')
    }
    verify()
    return () => { cancelled = true }
  }, [reference, trigger])

  const groupId = data?.groupId
  const { data: billing } = useGetGroupBillingSummaryQuery(groupId, { skip: !groupId || state !== 'success' })
  const returnToGroup = groupId ? `/staff/group-reservations/${groupId}` : '/staff/group-reservations'
  const attempt = data?.paymentAttempt
  const isWaiting = state === 'verifying' || state === 'pending'

  return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card">
    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">Group payment</p>
    {isWaiting && <><LoaderCircle className="mx-auto mt-6 animate-spin text-brand motion-reduce:animate-none" size={36} /><h1 className="mt-5 font-heading text-2xl font-bold text-brand">{state === 'pending' ? 'Payment is still being confirmed' : 'Verifying your payment'}</h1><p className="mt-3 text-sm text-text-secondary">We are checking the payment with Chapa. This page will show success only after server verification.</p></>}
    {state === 'success' && <><CheckCircle2 className="mx-auto mt-6 text-success" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-success-dark">Payment confirmed</h1><p className="mt-3 text-sm text-text-secondary">The master folio has been updated with the verified payment.</p>{attempt && <p className="mt-2 text-sm text-text-secondary">{attempt.amount} {attempt.currency} · {attempt.chapaReference || attempt.merchantReference}</p>}{billing?.data?.masterFolio?.totals && <p className="mt-2 font-semibold text-text-secondary">Outstanding balance: {Number(billing.data.masterFolio.totals.balanceDue || 0).toFixed(2)} ETB</p>}</>}
    {['failed', 'notFound', 'temporary', 'missing'].includes(state) && <><CircleAlert className="mx-auto mt-6 text-danger" size={42} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{state === 'notFound' ? 'Payment not found' : state === 'missing' ? 'Payment reference missing' : state === 'temporary' ? 'Verification is unavailable' : 'Payment was not completed'}</h1><p className="mt-3 text-sm text-text-secondary">{state === 'temporary' ? `Please review the group billing page and retry verification if needed. (${checks}/${MAX_CHECKS})` : 'No payment is marked successful until the backend verifies it.'}</p></>}
    <Link to={returnToGroup} className="mt-7 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">Return to group billing</Link>
  </section></main>
}

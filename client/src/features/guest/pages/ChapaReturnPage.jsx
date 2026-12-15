import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from '../../../i18n'
import { useLazyGetGuestChapaReturnStatusQuery } from '../guestReservationApi'

const MAX_CHECKS = 12
const CHECK_DELAY_MS = 5000

const referenceFrom = (params) => params.get('trx_ref') || params.get('tx_ref') || params.get('merchant_reference') || params.get('reference') || ''
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

const failedCodes = new Set(['PAYMENT_AMOUNT_MISMATCH', 'PAYMENT_CURRENCY_MISMATCH', 'PAYMENT_TX_REF_MISMATCH', 'PAYMENT_ENVIRONMENT_MISMATCH', 'PAYMENT_NOT_SUCCESSFUL', 'PROVIDER_REJECTED'])

export default function ChapaReturnPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const reference = referenceFrom(params)
  const { isInitializing, isAuthenticated } = useSelector((state) => state.auth)
  const [checkStatus, setCheckStatus] = useState('verifying')
  const [checkCount, setCheckCount] = useState(0)
  const [payment, setPayment] = useState(null)
  const [trigger] = useLazyGetGuestChapaReturnStatusQuery()

  useEffect(() => {
    if (!reference || isInitializing) return undefined
    if (!isAuthenticated) return undefined

    let cancelled = false
    const verify = async () => {
      for (let count = 0; count < MAX_CHECKS && !cancelled; count += 1) {
        setCheckCount(count + 1)
        try {
          const response = await trigger(reference, false).unwrap()
          if (cancelled) return
          setPayment(response?.data || null)
          const status = response?.data?.status
          if (status === 'SUCCESS') { setCheckStatus('success'); return }
          if (status && status !== 'PENDING') { setCheckStatus('failed'); return }
          setCheckStatus('pending')
        } catch (error) {
          if (cancelled) return
          const code = error?.data?.code
          if (error?.status === 401) { setCheckStatus('auth'); return }
          if (error?.status === 404 && code === 'PAYMENT_ATTEMPT_NOT_FOUND') { setCheckStatus('notFound'); return }
          if (failedCodes.has(code)) { setCheckStatus('failed'); return }
          setCheckStatus('temporary')
        }
        if (count < MAX_CHECKS - 1) await sleep(CHECK_DELAY_MS)
      }
      if (!cancelled) setCheckStatus('temporary')
    }
    verify()
    return () => { cancelled = true }
  }, [isAuthenticated, isInitializing, reference, trigger])

  const attempt = payment?.paymentAttempt
  const reservation = payment?.reservation
  const reservationId = reservation?._id
  const status = checkStatus === 'success' ? 'SUCCESS' : payment?.status
  const authRequired = Boolean(reference && !isInitializing && !isAuthenticated)
  const waiting = !authRequired && (checkStatus === 'verifying' || checkStatus === 'pending')

  return <main className="min-h-screen bg-app-bg px-5 py-16 text-text"><section className="mx-auto max-w-xl rounded-card border border-border bg-white p-8 text-center shadow-card"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">{t('paymentReturn.title')}</p>{waiting && <><LoaderCircle className="mx-auto mt-6 animate-spin text-brand motion-reduce:animate-none" size={34} /><h1 className="mt-5 font-heading text-2xl font-bold text-brand">{checkStatus === 'pending' ? t('paymentReturn.processing') : t('paymentReturn.verifying')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.pendingText')}</p></>}{status === 'SUCCESS' && checkStatus === 'success' && <><CheckCircle2 className="mx-auto mt-6 text-success" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-success-dark">{t('paymentReturn.success')}</h1><p className="mt-3 font-semibold text-text">{t('paymentReturn.paid')}</p>{attempt?.chapaReference && <p className="mt-2 text-sm text-text-secondary">{attempt.chapaReference} · {attempt.amount} ETB</p>}{reservation && <p className="mt-2 text-sm text-text-secondary">{reservation.reservationNumber || reservation._id}</p>}</>}{checkStatus === 'failed' && <><CircleAlert className="mx-auto mt-6 text-danger" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{t('paymentReturn.failed')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.failedText')}</p></>}{checkStatus === 'notFound' && <><CircleAlert className="mx-auto mt-6 text-danger" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{t('paymentReturn.notFound')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.notFoundText')}</p></>}{checkStatus === 'temporary' && <><CircleAlert className="mx-auto mt-6 text-danger" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{t('paymentReturn.unavailable')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.unavailableText')}</p><p className="mt-2 text-xs text-text-muted">{checkCount}/{MAX_CHECKS}</p></>}{(authRequired || checkStatus === 'auth') && <><CircleAlert className="mx-auto mt-6 text-danger" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{t('paymentReturn.authentication')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.authenticationText')}</p></>}{!reference && <><CircleAlert className="mx-auto mt-6 text-danger" size={38} /><h1 className="mt-5 font-heading text-2xl font-bold text-danger">{t('paymentReturn.unavailable')}</h1><p className="mt-3 text-sm text-text-secondary">{t('paymentReturn.missingReference')}</p></>}{reservationId && status === 'SUCCESS' && <Link to={`/guest/reservations/${reservationId}`} className="mt-6 inline-flex rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-white">{t('paymentReturn.reservation')}</Link>}<div><Link to="/guest/reservations" className="mt-6 inline-block text-sm font-semibold text-brand">{t('paymentReturn.returnReservations')}</Link></div></section></main>
}

import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import SeoHead from './SeoHead'

function RouteLoadingFallback() {
  return <div className="flex min-h-screen items-center justify-center bg-app-bg text-sm text-text-muted" role="status">Loading…</div>
}

export default function SeoRouteLayout() {
  return <><SeoHead /><Suspense fallback={<RouteLoadingFallback />}><Outlet /></Suspense></>
}

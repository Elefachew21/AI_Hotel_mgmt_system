import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { selectCurrentRole, selectPermissions } from './authSelectors'
import { getStaffLandingPath } from './workspaceRouting'

export default function StaffWorkspaceRoute() {
  const role = useSelector(selectCurrentRole)
  const permissions = useSelector(selectPermissions)
  const location = useLocation()

  const roleName = String(role?.name || '').trim().toUpperCase()
  if (!roleName) return <Navigate to="/forbidden" replace />
  if (roleName === 'GUEST') return <Navigate to="/guest" replace />
  const landingPath = getStaffLandingPath(roleName, permissions)
  if (location.pathname === '/staff' && landingPath !== '/staff') return <Navigate to={landingPath} replace />

  return <Outlet />
}

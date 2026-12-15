const normalizeRole = (roleName) => String(roleName || '').trim().toUpperCase()
const normalizePermissions = (permissions) => (Array.isArray(permissions) ? permissions : []).map((permission) => String(permission).trim())

export const getStaffLandingPath = (roleName, permissions = []) => {
  const role = normalizeRole(roleName); const granted = normalizePermissions(permissions)
  if (role === 'SUPER_ADMIN') return '/staff'
  if (role === 'WAITER' && granted.includes('restaurant:waiter:serve')) return '/staff/waiter'
  if (role === 'KITCHEN_STAFF' && granted.includes('kitchen:kots:read')) return '/staff/kitchen'
  if (granted.includes('reservations:read') || granted.includes('rooms:read') || granted.includes('users:read')) return '/staff'
  if (granted.includes('restaurant:waiter:serve')) return '/staff/waiter'
  if (granted.includes('kitchen:kots:read')) return '/staff/kitchen'
  if (granted.includes('housekeeping:read-all') || granted.includes('housekeeping:start') || granted.includes('housekeeping:complete')) return '/staff/housekeeping'
  if (granted.includes('maintenance:read')) return '/staff/maintenance'
  if (granted.includes('inventory:items:read')) return '/staff/inventory'
  return '/staff'
}

export const canAccessStaffPath = (path, roleName, permissions = []) => {
  const role = normalizeRole(roleName); const granted = normalizePermissions(permissions)
  if (!path?.startsWith('/staff')) return false
  if (role === 'SUPER_ADMIN') return true
  if (path === '/staff' || path === '/staff/profile' || path === '/staff/preferences') return true
  if (path.startsWith('/staff/waiter')) return granted.includes('restaurant:waiter:serve') || granted.includes('restaurant:manage')
  if (path.startsWith('/staff/kitchen')) return granted.includes('kitchen:kots:read')
  if (path.startsWith('/staff/reservations')) return granted.includes('reservations:read')
  if (path.startsWith('/staff/rooms')) return granted.includes('rooms:read')
  if (path.startsWith('/staff/users')) return granted.includes('users:read')
  if (path.startsWith('/staff/roles')) return granted.includes('roles:read')
  if (path.startsWith('/staff/profile') || path.startsWith('/staff/preferences')) return true
  return false
}

import { useSelector } from 'react-redux'
import { selectHasAllPermissions, selectHasAnyPermission, selectHasPermission } from './authSelectors'

export default function PermissionGate({ permission, allOf, anyOf, fallback = null, children }) {
  const hasPermission = useSelector(selectHasPermission(permission))
  const hasAll = useSelector(selectHasAllPermissions(allOf))
  const hasAny = useSelector(selectHasAnyPermission(anyOf))
  const allowed = permission ? hasPermission : allOf ? hasAll : anyOf ? hasAny : true
  return allowed ? children : fallback
}

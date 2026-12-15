import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  selectIsAuthenticated,
  selectIsInitializing,
  selectPermissions,
  selectHasRole,
  selectCurrentRole,
} from './authSelectors';

export default function ProtectedRoute({
  requiredPermissions = [],
  requiredAnyPermissions = [],
  requiredRole = null,
}) {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const isInitializing = useSelector(selectIsInitializing);
  const permissions = useSelector(selectPermissions);
  const role = useSelector(selectCurrentRole);
  const hasRequiredRole = useSelector(selectHasRole(requiredRole));
  const location = useLocation();

  if (isInitializing) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p role="status">Restoring your session...</p>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const normalizedRole = String(role?.name || '').trim().toUpperCase();
  const normalizedPermissions = (Array.isArray(permissions) ? permissions : []).map((permission) => String(permission).trim());
  const hasRequiredPermissions =
    normalizedRole === 'SUPER_ADMIN' ||
    requiredPermissions.every((permission) => normalizedPermissions.includes(permission));
  const hasAnyRequiredPermission =
    normalizedRole === 'SUPER_ADMIN' ||
    !requiredAnyPermissions.length ||
    requiredAnyPermissions.some((permission) =>
      normalizedPermissions.includes(permission),
    );

  if (!hasRequiredPermissions || !hasAnyRequiredPermission) {
    return <Navigate to="/forbidden" replace />;
  }

  if (requiredRole && !hasRequiredRole) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}

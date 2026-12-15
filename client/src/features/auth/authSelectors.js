export const selectCurrentUser = (state) => state.auth.user

export const selectCurrentRole = (state) => state.auth.role

export const selectPermissions = (state) => state.auth.permissions

export const selectAccessToken = (state) => state.auth.accessToken

export const selectIsAuthenticated = (state) =>
  state.auth.isAuthenticated

export const selectIsInitializing = (state) =>
  state.auth.isInitializing

export const selectHasPermission = (permission) => (state) =>
  state.auth.role?.name === 'SUPER_ADMIN' || state.auth.permissions.includes(permission)

export const selectHasAllPermissions = (permissions = []) => (state) =>
  state.auth.role?.name === 'SUPER_ADMIN' ||
  permissions.every((permission) => state.auth.permissions.includes(permission))

export const selectHasAnyPermission = (permissions = []) => (state) =>
  state.auth.role?.name === 'SUPER_ADMIN' ||
  permissions.some((permission) => state.auth.permissions.includes(permission))

export const selectHasRole = (roleName) => (state) =>
  state.auth.role?.name === roleName

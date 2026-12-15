import { baseApi } from '../../services/api/baseApi'

export const rbacApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listUsers: builder.query({ query: ({ page = 1, limit = 25, search = '', role = '', status = '', accountType = '', emailVerified = '' } = {}) => { const params = new URLSearchParams({ page, limit }); if (search) params.set('search', search); if (role) params.set('role', role); if (status) params.set('status', status); if (accountType) params.set('accountType', accountType); if (emailVerified) params.set('emailVerified', emailVerified); return `/users?${params.toString()}` }, providesTags: ['User'] }),
    listAssignableStaffRoles: builder.query({ query: () => '/users/assignable-roles', providesTags: ['Role'] }),
    createStaff: builder.mutation({ query: (body) => ({ url: '/users', method: 'POST', body }), invalidatesTags: ['User'] }),
    updateUser: builder.mutation({ query: ({ id, ...body }) => ({ url: `/users/${id}/update`, method: 'PATCH', body }), invalidatesTags: ['User'] }),
    listRoles: builder.query({ query: () => '/roles', providesTags: ['Role'] }),
    listPermissions: builder.query({ query: () => '/roles/permissions/catalog', providesTags: ['Permission'] }),
    createRole: builder.mutation({ query: (body) => ({ url: '/roles', method: 'POST', body }), invalidatesTags: ['Role'] }),
    updateRolePermissions: builder.mutation({ query: ({ id, permissionIds }) => ({ url: `/roles/${id}/permissions`, method: 'PATCH', body: { permissionIds } }), invalidatesTags: ['Role', 'Auth'] }),
    updateRoleDetails: builder.mutation({ query: ({ id, ...body }) => ({ url: `/roles/${id}/details`, method: 'PATCH', body }), invalidatesTags: ['Role', 'Auth'] }),
    updateRoleStatus: builder.mutation({ query: ({ id, isActive }) => ({ url: `/roles/${id}/status`, method: 'PATCH', body: { isActive } }), invalidatesTags: ['Role'] }),
    listDelegationPolicies: builder.query({ query: () => '/roles/delegation-policies', providesTags: ['DelegationPolicy'] }),
    getCurrentDelegationPolicy: builder.query({ query: () => '/roles/delegation-policies/current', providesTags: ['DelegationPolicy'] }),
    saveDelegationPolicy: builder.mutation({ query: (body) => ({ url: '/roles/delegation-policies', method: 'PUT', body }), invalidatesTags: ['DelegationPolicy'] }),
    listStaffCreationPolicies: builder.query({ query: () => '/staff-creation-policies', providesTags: ['StaffCreationPolicy'] }),
    saveStaffCreationPolicy: builder.mutation({ query: (body) => ({ url: '/staff-creation-policies', method: 'PUT', body }), invalidatesTags: ['StaffCreationPolicy'] }),
    getOperationalSettings: builder.query({ query: () => '/operational-settings', providesTags: ['OperationalSettings'] }),
    updateOperationalSettings: builder.mutation({ query: (body) => ({ url: '/operational-settings', method: 'PATCH', body }), invalidatesTags: ['OperationalSettings'] }),
  }),
})

export const { useListUsersQuery, useListAssignableStaffRolesQuery, useCreateStaffMutation, useUpdateUserMutation, useListRolesQuery, useListPermissionsQuery, useCreateRoleMutation, useUpdateRoleDetailsMutation, useUpdateRolePermissionsMutation, useUpdateRoleStatusMutation, useListDelegationPoliciesQuery, useGetCurrentDelegationPolicyQuery, useSaveDelegationPolicyMutation, useListStaffCreationPoliciesQuery, useSaveStaffCreationPolicyMutation, useGetOperationalSettingsQuery, useUpdateOperationalSettingsMutation } = rbacApi

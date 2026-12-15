import { baseApi } from '../../services/api/baseApi'

const idempotencyKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `maintenance-${Date.now()}-${Math.random().toString(16).slice(2)}`)

export const maintenanceApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listMaintenanceRequests: builder.query({
      query: ({ page = 1, limit = 20, status = '', severity = '', category = '', room = '', assignedTo = '', requiresManagementReview = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        for (const [key, value] of Object.entries({ status, severity, category, room, assignedTo, requiresManagementReview })) if (value) params.set(key, value)
        return `/maintenance?${params.toString()}`
      },
      providesTags: ['MaintenanceRequest'],
    }),
    getMaintenanceRequest: builder.query({ query: (id) => `/maintenance/${id}`, providesTags: (result, error, id) => [{ type: 'MaintenanceRequest', id }] }),
    createMaintenanceRequest: builder.mutation({ query: (body) => ({ url: '/maintenance', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest', 'Room'] }),
    assignMaintenanceRequest: builder.mutation({ query: ({ id, assignedTo }) => ({ url: `/maintenance/${id}/assign`, method: 'PATCH', body: { assignedTo }, headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest'] }),
    startMaintenanceRequest: builder.mutation({ query: (id) => ({ url: `/maintenance/${id}/start`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest', 'Room'] }),
    completeMaintenanceRequest: builder.mutation({ query: ({ id, resolutionNotes = '' }) => ({ url: `/maintenance/${id}/complete`, method: 'PATCH', body: { resolutionNotes }, headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest', 'Room'] }),
    cancelMaintenanceRequest: builder.mutation({ query: (id) => ({ url: `/maintenance/${id}/cancel`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest', 'Room'] }),
    decideMaintenance: builder.mutation({ query: ({ id, decision, reason }) => ({ url: `/maintenance/${id}/management-decision`, method: 'PATCH', body: { decision, reason }, headers: { 'Idempotency-Key': idempotencyKey() } }), invalidatesTags: ['MaintenanceRequest', 'Room'] }),
  }),
})

export const { useListMaintenanceRequestsQuery, useGetMaintenanceRequestQuery, useCreateMaintenanceRequestMutation, useAssignMaintenanceRequestMutation, useStartMaintenanceRequestMutation, useCompleteMaintenanceRequestMutation, useCancelMaintenanceRequestMutation, useDecideMaintenanceMutation } = maintenanceApi

import { baseApi } from '../../services/api/baseApi'

export const auditApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listAuditEvents: builder.query({
      query: ({ page = 1, limit = 25, action = '', resourceType = '', outcome = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        if (action) params.set('action', action)
        if (resourceType) params.set('resourceType', resourceType)
        if (outcome) params.set('outcome', outcome)
        return `/audit-logs?${params.toString()}`
      },
      providesTags: ['AuditLog'],
    }),
  }),
})

export const { useListAuditEventsQuery } = auditApi

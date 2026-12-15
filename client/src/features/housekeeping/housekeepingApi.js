import { baseApi } from '../../services/api/baseApi'

export const housekeepingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listHousekeepingTasks: builder.query({
      query: ({ page = 1, limit = 25, search = '', status = '', roomId = '', assignedStaff = '', reason = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        for (const [key, value] of Object.entries({ search, status, roomId, assignedStaff, reason })) if (value) params.set(key, value)
        return `/housekeeping?${params.toString()}`
      },
      providesTags: ['HousekeepingTask'],
    }),
    getHousekeepingTask: builder.query({ query: (id) => `/housekeeping/${id}`, providesTags: (result, error, id) => [{ type: 'HousekeepingTask', id }] }),
    assignHousekeepingTask: builder.mutation({ query: ({ id, housekeeperId }) => ({ url: `/housekeeping/${id}/assignment`, method: 'PATCH', body: { housekeeperId } }), invalidatesTags: ['HousekeepingTask'] }),
    startHousekeepingTask: builder.mutation({ query: ({ id, idempotencyKey }) => ({ url: `/housekeeping/${id}/start`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['HousekeepingTask', 'Room'] }),
    completeHousekeepingTask: builder.mutation({ query: ({ id, idempotencyKey }) => ({ url: `/housekeeping/${id}/complete`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['HousekeepingTask', 'Room'] }),
  }),
})

export const { useListHousekeepingTasksQuery, useGetHousekeepingTaskQuery, useAssignHousekeepingTaskMutation, useStartHousekeepingTaskMutation, useCompleteHousekeepingTaskMutation } = housekeepingApi

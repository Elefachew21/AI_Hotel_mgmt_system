import { baseApi } from '../../services/api/baseApi'

export const dashboardApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDashboardSummary: builder.query({
      query: ({ period = 'TODAY' } = {}) => `/dashboard/summary?period=${encodeURIComponent(period)}`,
      providesTags: ['DashboardSummary'],
    }),
  }),
})

export const { useGetDashboardSummaryQuery } = dashboardApi

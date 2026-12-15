import { baseApi } from '../../services/api/baseApi'

export const dashboardApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDashboardSummary: builder.query({
      query: () => '/dashboard/summary',
      providesTags: ['DashboardSummary'],
    }),
  }),
})

export const { useGetDashboardSummaryQuery } = dashboardApi

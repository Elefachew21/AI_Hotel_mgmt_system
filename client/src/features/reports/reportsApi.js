import { baseApi } from '../../services/api/baseApi'

export const reportsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReportsOverview: builder.query({ query: (period = 'DAILY') => `/reports/overview?period=${encodeURIComponent(period)}` }),
    getRevenueReport: builder.query({ query: (period = 'DAILY') => `/reports/revenue?period=${encodeURIComponent(period)}` }),
    getInventoryReport: builder.query({ query: (period = 'DAILY') => `/reports/inventory?period=${encodeURIComponent(period)}` }),
  }),
})

export const { useGetReportsOverviewQuery, useGetRevenueReportQuery, useGetInventoryReportQuery } = reportsApi

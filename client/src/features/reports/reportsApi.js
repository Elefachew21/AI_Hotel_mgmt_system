import { baseApi } from '../../services/api/baseApi'

export const reportsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReportsOverview: builder.query({ query: (period = 'DAILY') => `/reports/overview?period=${encodeURIComponent(period)}` }),
    getRevenueReport: builder.query({ query: (period = 'DAILY') => `/reports/revenue?period=${encodeURIComponent(period)}` }),
    getInventoryReport: builder.query({ query: (period = 'DAILY') => `/reports/inventory?period=${encodeURIComponent(period)}` }),
    getSentimentReport: builder.query({
      query: ({ period = 'DAILY', startDate, endDate, sourceType, status, page = 1, limit = 10 } = {}) => {
        const params = new URLSearchParams({ period, page: String(page), limit: String(limit) })
        if (startDate) params.set('startDate', startDate)
        if (endDate) params.set('endDate', endDate)
        if (sourceType) params.set('sourceType', sourceType)
        if (status) params.set('status', status)
        return `/reports/sentiment?${params.toString()}`
      },
    }),
  }),
})

export const { useGetReportsOverviewQuery, useGetRevenueReportQuery, useGetInventoryReportQuery, useGetSentimentReportQuery } = reportsApi

import { baseApi } from '../../services/api/baseApi'
export const pricingApi = baseApi.injectEndpoints({ endpoints: (builder) => ({ getPublicPricing: builder.query({ query: () => '/public/pricing', providesTags: ['PublicPricing'] }), getPublicPaymentOptions: builder.query({ query: () => '/public/payment-options', providesTags: ['PublicPaymentOptions'] }) }) })
export const { useGetPublicPricingQuery, useGetPublicPaymentOptionsQuery } = pricingApi

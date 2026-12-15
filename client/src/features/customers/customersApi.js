import { baseApi } from '../../services/api/baseApi'

export const customersApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listCustomerDirectory: builder.query({ query: ({ page = 1, limit = 25, search = '' } = {}) => { const params = new URLSearchParams({ page, limit }); if (search) params.set('search', search); return `/customers?${params.toString()}` }, providesTags: ['Customer'] }),
    getCustomer: builder.query({ query: (id) => `/customers/${id}`, providesTags: (result, error, id) => [{ type: 'Customer', id }] }),
    createCustomer: builder.mutation({ query: (body) => ({ url: '/customers', method: 'POST', body }), invalidatesTags: ['Customer'] }),
    updateCustomer: builder.mutation({ query: ({ id, ...body }) => ({ url: `/customers/${id}`, method: 'PATCH', body }), invalidatesTags: ['Customer'] }),
    listCustomerReservations: builder.query({ query: ({ customerId, page = 1, limit = 10 } = {}) => `/reservations?customerId=${encodeURIComponent(customerId)}&page=${page}&limit=${limit}`, providesTags: ['Reservation'] }),
  }),
})

export const { useListCustomerDirectoryQuery, useGetCustomerQuery, useCreateCustomerMutation, useUpdateCustomerMutation, useListCustomerReservationsQuery } = customersApi

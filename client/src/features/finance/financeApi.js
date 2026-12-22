import { baseApi } from '../../services/api/baseApi'

const newIdempotencyKey = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const financeApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFolioByReservation: builder.query({
      query: (reservationId) => `/folios/reservation/${reservationId}`,
      providesTags: (result, error, reservationId) => [{ type: 'Folio', id: reservationId }],
    }),
    recordPayment: builder.mutation({
      query: ({ body, idempotencyKey = newIdempotencyKey() }) => ({ url: '/payments', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: (result, error, { body }) => [{ type: 'Folio', id: body.folioId }],
    }),
    listPendingAlternativePayments: builder.query({ query: () => '/payments/alternative/pending', providesTags: ['Payment'] }),
    verifyAlternativePayment: builder.mutation({ query: ({ id, decision, rejectionReason, idempotencyKey }) => ({ url: `/payments/alternative/${id}/verify`, method: 'PATCH', body: { decision, rejectionReason }, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['Payment', 'Folio', 'Reservation'] }),
    initializeChapaPayment: builder.mutation({
      query: ({ body, idempotencyKey }) => ({ url: '/payments/chapa/initialize', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
    }),
    getGroupChapaReturnStatus: builder.query({
      query: (reference) => `/payments/chapa/group/return-status?reference=${encodeURIComponent(reference)}`,
      providesTags: ['Folio', 'GroupReservation'],
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          if (data?.data?.status === 'SUCCESS') {
            dispatch(baseApi.util.invalidateTags(['Folio', 'GroupReservation']))
          }
        } catch {
          // The return page displays the verification failure state.
        }
      },
    }),
    getStaffChapaReturnStatus: builder.query({
      query: (reference) => `/payments/chapa/staff/return-status?reference=${encodeURIComponent(reference)}`,
      providesTags: ['Folio', 'Reservation'],
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          if (data?.data?.status === 'SUCCESS') {
            dispatch(baseApi.util.invalidateTags(['Folio', 'Reservation']))
          }
        } catch {
          // The return page displays the verification failure state.
        }
      },
    }),
    closeFolio: builder.mutation({
      query: ({ id, idempotencyKey = newIdempotencyKey() }) => ({ url: `/folios/${id}/close`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Folio'],
    }),
  }),
})

export const { useGetFolioByReservationQuery, useRecordPaymentMutation, useListPendingAlternativePaymentsQuery, useVerifyAlternativePaymentMutation, useInitializeChapaPaymentMutation, useGetGroupChapaReturnStatusQuery, useLazyGetGroupChapaReturnStatusQuery, useGetStaffChapaReturnStatusQuery, useLazyGetStaffChapaReturnStatusQuery, useCloseFolioMutation } = financeApi

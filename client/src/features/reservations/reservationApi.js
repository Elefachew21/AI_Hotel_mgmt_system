import { baseApi } from '../../services/api/baseApi'

export const reservationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listReservations: builder.query({
      query: ({ page = 1, limit = 25, search = '', status = '', paymentStatus = '', checkInFrom = '', checkInTo = '', checkOutFrom = '', checkOutTo = '', roomTypeId = '', reservationType = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        for (const [key, value] of Object.entries({ search, status, paymentStatus, checkInFrom, checkInTo, checkOutFrom, checkOutTo, roomTypeId, reservationType })) if (value) params.set(key, value)
        return `/reservations?${params.toString()}`
      },
      providesTags: ['Reservation'],
    }),
    listCustomers: builder.query({
      query: () => '/customers',
      providesTags: ['Customer'],
    }),
    getReservation: builder.query({
      query: (id) => `/reservations/${id}`,
      providesTags: (result, error, id) => [{ type: 'Reservation', id }],
    }),
    createReservation: builder.mutation({
      query: ({ body, idempotencyKey }) => ({
        url: '/reservations',
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      invalidatesTags: ['Reservation', 'Room'],
    }),
    updateReservation: builder.mutation({
      query: ({ id, body, idempotencyKey }) => ({
        url: `/reservations/${id}`,
        method: 'PATCH',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      invalidatesTags: ['Reservation', 'Room'],
    }),
    confirmReservation: builder.mutation({
      query: ({ id, idempotencyKey }) => ({ url: `/reservations/${id}/confirm`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Reservation', 'Room'],
    }),
    checkInReservation: builder.mutation({
      query: ({ id, idempotencyKey }) => ({ url: `/reservations/${id}/check-in`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Reservation', 'Room', 'Folio'],
    }),
    checkOutReservation: builder.mutation({
      query: ({ id, idempotencyKey }) => ({ url: `/reservations/${id}/check-out`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Reservation', 'Room', 'Folio', 'HousekeepingTask'],
    }),
    createGroupReservation: builder.mutation({
      query: ({ body, idempotencyKey }) => ({ url: '/group-reservations', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Reservation', 'Room', 'Folio', 'GroupReservation'],
    }),
    createMasterFolio: builder.mutation({
      query: ({ groupId, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/master-folio`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['Reservation', 'Folio', 'GroupReservation'],
    }),
    listGroupReservations: builder.query({
      query: ({ page = 1, limit = 25 } = {}) => `/group-reservations?page=${page}&limit=${limit}`,
      providesTags: ['GroupReservation'],
    }),
    getGroupReservation: builder.query({
      query: (id) => `/group-reservations/${id}`,
      providesTags: (result, error, id) => [{ type: 'GroupReservation', id }],
    }),
    getGroupBillingSummary: builder.query({
      query: (id) => `/group-reservations/${id}/billing`,
      providesTags: (result, error, id) => [{ type: 'GroupReservation', id }, 'Folio'],
    }),
    listGroupTransfers: builder.query({ query: (id) => `/group-reservations/${id}/transfers`, providesTags: ['GroupReservation', 'Folio'] }),
    transferGroupCharge: builder.mutation({ query: ({ groupId, folioItemId, reason, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/transfers`, method: 'POST', body: { folioItemId, reason }, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GroupReservation', 'Folio'] }),
    createGroupInvoice: builder.mutation({ query: ({ groupId, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/invoice`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GroupReservation', 'Folio'] }),
    addGroupMember: builder.mutation({
      query: ({ groupId, reservationId, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/members`, method: 'POST', body: { reservationId }, headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['GroupReservation', 'Reservation', 'Room'],
    }),
    removeGroupMember: builder.mutation({
      query: ({ groupId, reservationId, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/members/${reservationId}`, method: 'DELETE', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['GroupReservation', 'Reservation', 'Room'],
    }),
    cancelGroupReservation: builder.mutation({
      query: ({ groupId, idempotencyKey }) => ({ url: `/group-reservations/${groupId}/cancel`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
      invalidatesTags: ['GroupReservation', 'Reservation', 'Room', 'Folio'],
    }),
  }),
})

export const { useListReservationsQuery, useListCustomersQuery, useGetReservationQuery, useCreateReservationMutation, useUpdateReservationMutation, useConfirmReservationMutation, useCheckInReservationMutation, useCheckOutReservationMutation, useCreateGroupReservationMutation, useCreateMasterFolioMutation, useListGroupReservationsQuery, useGetGroupReservationQuery, useGetGroupBillingSummaryQuery, useListGroupTransfersQuery, useTransferGroupChargeMutation, useCreateGroupInvoiceMutation, useAddGroupMemberMutation, useRemoveGroupMemberMutation, useCancelGroupReservationMutation } = reservationApi

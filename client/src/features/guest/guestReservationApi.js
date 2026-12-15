import { baseApi } from '../../services/api/baseApi'

export const guestReservationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listGuestReservations: builder.query({ query: ({ page = 1, limit = 25 } = {}) => `/guest/reservations?page=${page}&limit=${limit}`, providesTags: ['GuestReservation'] }),
    getGuestReservation: builder.query({ query: (id) => `/guest/reservations/${id}`, providesTags: (result, error, id) => [{ type: 'GuestReservation', id }] }),
    listGuestAvailableRooms: builder.query({ query: ({ roomTypeId = '', checkInDate, checkOutDate, numberOfGuests }) => { const params = new URLSearchParams({ checkInDate, checkOutDate, numberOfGuests }); if (roomTypeId) params.set('roomTypeId', roomTypeId); return `/guest/reservations/availability?${params.toString()}` }, providesTags: ['Room'] }),
    createGuestReservation: builder.mutation({ query: ({ body, idempotencyKey }) => ({ url: '/guest/reservations', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GuestReservation', 'Reservation', 'Room'] }),
    initializeGuestChapa: builder.mutation({ query: ({ reservationId, idempotencyKey }) => ({ url: '/payments/chapa/guest/initialize', method: 'POST', body: { reservationId }, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GuestReservation'] }),
    cancelGuestReservation: builder.mutation({ query: ({ reservationId, idempotencyKey }) => ({ url: `/guest/reservations/${reservationId}/cancel`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GuestReservation', 'Reservation', 'Room'] }),
    submitGuestAlternativePayment: builder.mutation({ query: ({ reservationId, body, idempotencyKey }) => ({ url: `/guest/reservations/${reservationId}/alternative-payment`, method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['GuestReservation', 'Folio'] }),
    getGuestChapaReturnStatus: builder.query({ query: (reference) => `/payments/chapa/guest/return-status?reference=${encodeURIComponent(reference)}`, providesTags: ['GuestReservation', 'Reservation', 'Folio'], async onQueryStarted(_, { dispatch, queryFulfilled }) { try { const { data } = await queryFulfilled; if (data?.data?.status === 'SUCCESS') dispatch(baseApi.util.invalidateTags(['GuestReservation', 'Reservation', 'Folio'])) } catch { /* The return page handles bounded retries and safe error states. */ } } }),
  }),
})
export const { useListGuestReservationsQuery, useGetGuestReservationQuery, useListGuestAvailableRoomsQuery, useCreateGuestReservationMutation, useInitializeGuestChapaMutation, useSubmitGuestAlternativePaymentMutation, useCancelGuestReservationMutation, useGetGuestChapaReturnStatusQuery, useLazyGetGuestChapaReturnStatusQuery } = guestReservationApi

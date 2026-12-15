import { baseApi } from '../../services/api/baseApi'

export const restaurantWorkflowApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listRestaurantTables: builder.query({ query: () => '/restaurant/tables', providesTags: ['RestaurantTable'] }),
    createRestaurantTable: builder.mutation({ query: (body) => ({ url: '/restaurant/tables', method: 'POST', body }), invalidatesTags: ['RestaurantTable'] }),
    updateRestaurantTable: builder.mutation({ query: ({ id, ...body }) => ({ url: `/restaurant/tables/${id}`, method: 'PATCH', body }), invalidatesTags: ['RestaurantTable'] }),
    updateMenuItemRecipe: builder.mutation({ query: ({ id, recipe }) => ({ url: `/restaurant/menu-items/${id}/recipe`, method: 'PATCH', body: { recipe } }), invalidatesTags: ['MenuItem'] }),
    regenerateTableToken: builder.mutation({ query: (id) => ({ url: `/restaurant/tables/${id}/regenerate-token`, method: 'POST' }), invalidatesTags: ['RestaurantTable'] }),
    listWaiterAssignments: builder.query({ query: () => '/restaurant/waiter-assignments', providesTags: ['RestaurantTable'] }),
    listRestaurantWaiters: builder.query({ query: () => '/restaurant/waiters', providesTags: ['User'] }),
    listRestaurantNotifications: builder.query({ query: () => '/notifications?limit=10', providesTags: ['Notification'] }),
    markAllNotificationsRead: builder.mutation({ query: () => ({ url: '/notifications/read-all', method: 'PATCH' }), invalidatesTags: ['Notification'] }),
    assignWaiter: builder.mutation({ query: ({ tableId, waiterId }) => ({ url: `/restaurant/tables/${tableId}/waiter`, method: 'POST', body: { waiterId } }), invalidatesTags: ['RestaurantTable'] }),
    getPublicTable: builder.query({ query: (token) => `/public/restaurant/tables/${token}`, providesTags: ['PublicRestaurantTable'] }),
    startRestaurantOrderSession: builder.mutation({ query: ({ tableToken, idempotencyKey }) => ({ url: '/public/restaurant/order-sessions', method: 'POST', body: { tableToken }, headers: { 'Idempotency-Key': idempotencyKey } }) }),
    submitRestaurantOrder: builder.mutation({ query: ({ body, idempotencyKey }) => ({ url: '/public/restaurant/orders', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }) }),
    listKitchenTickets: builder.query({ query: (status) => ({ url: '/kitchen/kots', params: status ? { status } : undefined }), providesTags: ['Kitchen'] }),
    startKitchenTicket: builder.mutation({ query: ({ id, idempotencyKey }) => ({ url: `/kitchen/kots/${id}/preparing`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['Kitchen'] }),
    markKitchenReady: builder.mutation({ query: ({ id, idempotencyKey }) => ({ url: `/kitchen/kots/${id}/ready`, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['Kitchen', 'Notification', 'InventoryItem'] }),
    markKitchenServed: builder.mutation({ query: (id) => ({ url: `/kitchen/kots/${id}/served`, method: 'PATCH' }), invalidatesTags: ['Kitchen', 'Notification'] }),
    cancelKitchenTicket: builder.mutation({ query: ({ id, reason, idempotencyKey }) => ({ url: `/kitchen/kots/${id}/cancel`, method: 'PATCH', body: { reason }, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['Kitchen', 'Notification'] }),
    getPublicOrder: builder.query({ query: (token) => `/public/restaurant/orders/${token}`, providesTags: ['PublicRestaurantOrder'] }),
    getPublicBill: builder.query({ query: (token) => `/public/restaurant/bills/${token}`, providesTags: ['PublicRestaurantBill'] }),
    requestPublicBill: builder.mutation({ query: (token) => ({ url: `/public/restaurant/bills/${token}/request`, method: 'POST' }), invalidatesTags: ['PublicRestaurantBill', 'PublicRestaurantOrder'] }),
    submitRestaurantAlternativePayment: builder.mutation({ query: ({ billToken, body, idempotencyKey }) => ({ url: `/public/restaurant/bills/${billToken}/alternative-payment`, method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['PublicRestaurantBill', 'PublicRestaurantOrder'] }),
    initializeRestaurantChapa: builder.mutation({ query: ({ billToken, idempotencyKey }) => ({ url: '/payments/chapa/restaurant/initialize', method: 'POST', body: { billToken }, headers: { 'Idempotency-Key': idempotencyKey } }) }),
    getRestaurantPaymentReturnStatus: builder.query({ query: (reference) => ({ url: '/payments/chapa/restaurant/return-status', params: { reference } }) }),
  }),
})

export const { useListRestaurantTablesQuery, useCreateRestaurantTableMutation, useUpdateRestaurantTableMutation, useUpdateMenuItemRecipeMutation, useRegenerateTableTokenMutation, useListWaiterAssignmentsQuery, useListRestaurantWaitersQuery, useListRestaurantNotificationsQuery, useMarkAllNotificationsReadMutation, useAssignWaiterMutation, useGetPublicTableQuery, useStartRestaurantOrderSessionMutation, useSubmitRestaurantOrderMutation, useListKitchenTicketsQuery, useStartKitchenTicketMutation, useMarkKitchenReadyMutation, useMarkKitchenServedMutation, useCancelKitchenTicketMutation, useGetPublicOrderQuery, useGetPublicBillQuery, useRequestPublicBillMutation, useSubmitRestaurantAlternativePaymentMutation, useInitializeRestaurantChapaMutation, useLazyGetRestaurantPaymentReturnStatusQuery } = restaurantWorkflowApi

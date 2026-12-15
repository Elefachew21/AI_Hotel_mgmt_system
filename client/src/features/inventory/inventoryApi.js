import { baseApi } from '../../services/api/baseApi'

export const inventoryApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listInventoryItems: builder.query({
      query: ({ page = 1, limit = 20, search = '', category = '', isActive = '', lowStock = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        if (search) params.set('search', search)
        if (category) params.set('category', category)
        if (isActive !== '') params.set('isActive', isActive)
        if (lowStock) params.set('lowStock', 'true')
        return `/inventory/items?${params.toString()}`
      },
      providesTags: ['InventoryItem'],
    }),
    getInventoryItem: builder.query({ query: (id) => `/inventory/items/${id}`, providesTags: (result, error, id) => [{ type: 'InventoryItem', id }] }),
    createInventoryItem: builder.mutation({ query: ({ body, idempotencyKey }) => ({ url: '/inventory/items', method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['InventoryItem'] }),
    updateInventoryItem: builder.mutation({ query: ({ id, idempotencyKey, ...body }) => ({ url: `/inventory/items/${id}`, method: 'PATCH', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['InventoryItem'] }),
    listInventorySuppliers: builder.query({ query: () => '/inventory/suppliers?isActive=true&limit=100', providesTags: ['InventorySupplier'] }),
    listInventoryMovements: builder.query({ query: ({ itemId, page = 1, limit = 20, movementType = '' } = {}) => { const params = new URLSearchParams({ page, limit }); if (movementType) params.set('movementType', movementType); return itemId ? `/inventory/items/${itemId}/movements?${params.toString()}` : `/inventory/movements?${params.toString()}` }, providesTags: ['StockMovement'] }),
    receiveInventoryStock: builder.mutation({ query: ({ id, idempotencyKey, ...body }) => ({ url: `/inventory/items/${id}/receipts`, method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['InventoryItem', 'StockMovement'] }),
    issueInventoryStock: builder.mutation({ query: ({ id, idempotencyKey, ...body }) => ({ url: `/inventory/items/${id}/issues`, method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['InventoryItem', 'StockMovement'] }),
    adjustInventoryStock: builder.mutation({ query: ({ id, idempotencyKey, ...body }) => ({ url: `/inventory/items/${id}/adjustments`, method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }), invalidatesTags: ['InventoryItem', 'StockMovement'] }),
  }),
})

export const { useListInventoryItemsQuery, useGetInventoryItemQuery, useCreateInventoryItemMutation, useUpdateInventoryItemMutation, useListInventorySuppliersQuery, useListInventoryMovementsQuery, useReceiveInventoryStockMutation, useIssueInventoryStockMutation, useAdjustInventoryStockMutation } = inventoryApi

import { baseApi } from '../../services/api/baseApi'

export const roomsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listRooms: builder.query({
      query: ({ page = 1, limit = 25, search = '', roomTypeId = '', status = '', minPrice = '', maxPrice = '', bedTypeId = '', floor = '' } = {}) => {
        const params = new URLSearchParams({ page, limit })
        if (search) params.set('search', search)
        if (roomTypeId) params.set('roomTypeId', roomTypeId)
        if (status) params.set('status', status)
        if (minPrice !== '') params.set('minPrice', minPrice)
        if (maxPrice !== '') params.set('maxPrice', maxPrice)
        if (bedTypeId) params.set('bedTypeId', bedTypeId)
        if (floor !== '') params.set('floor', floor)
        return `/rooms/list?${params.toString()}`
      },
      providesTags: ['Room'],
    }),
    getRoom: builder.query({
      query: (id) => `/rooms/${id}`,
      providesTags: (result, error, id) => [{ type: 'Room', id }],
    }),
    createRoom: builder.mutation({
      query: (body) => ({ url: '/rooms/create', method: 'POST', body }),
      invalidatesTags: ['Room'],
    }),
    updateRoom: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/rooms/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Room'],
    }),
    assignHousekeeper: builder.mutation({
      query: ({ id, housekeeperId }) => ({ url: `/rooms/${id}/housekeeper`, method: 'PATCH', body: { housekeeperId } }),
      invalidatesTags: ['Room', 'HousekeepingTask'],
    }),
    listRoomTypes: builder.query({
      query: ({ includeInactive = false } = {}) => `/room-types?includeInactive=${includeInactive}`,
      providesTags: ['RoomType'],
    }),
    listPublicRoomTypes: builder.query({
      query: () => '/public/room-types',
    }),
    createRoomType: builder.mutation({
      query: ({ file, ...values }) => {
        if (!file) return { url: '/room-types', method: 'POST', body: values }
        const body = new FormData()
        Object.entries(values).forEach(([key, value]) => body.append(key, Array.isArray(value) ? JSON.stringify(value) : value ?? ''))
        body.append('image', file)
        return { url: '/room-types', method: 'POST', body }
      },
      invalidatesTags: ['RoomType', 'Room'],
    }),
    updateRoomTypeStatus: builder.mutation({
      query: ({ id, isActive }) => ({ url: `/room-types/${id}/status`, method: 'PATCH', body: { isActive } }),
      invalidatesTags: ['RoomType', 'Room'],
    }),
    uploadRoomTypeImage: builder.mutation({
      query: ({ id, file }) => { const body = new FormData(); body.append('image', file); return { url: `/room-types/${id}/images`, method: 'POST', body } },
      invalidatesTags: ['RoomType'],
    }),
    removeRoomTypeImage: builder.mutation({
      query: ({ id }) => ({ url: `/room-types/${id}/image`, method: 'DELETE' }),
      invalidatesTags: ['RoomType'],
    }),
    listBedTypes: builder.query({
      query: ({ includeInactive = false } = {}) => `/bed-types?includeInactive=${includeInactive}`,
      providesTags: ['BedType'],
    }),
    createBedType: builder.mutation({
      query: (body) => ({ url: '/bed-types', method: 'POST', body }),
      invalidatesTags: ['BedType'],
    }),
    updateBedType: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/bed-types/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['BedType'],
    }),
    updateBedTypeStatus: builder.mutation({
      query: ({ id, isActive }) => ({ url: `/bed-types/${id}/status`, method: 'PATCH', body: { isActive } }),
      invalidatesTags: ['BedType', 'RoomType'],
    }),
  }),
})

export const { useListRoomsQuery, useGetRoomQuery, useCreateRoomMutation, useUpdateRoomMutation, useAssignHousekeeperMutation, useListRoomTypesQuery, useListPublicRoomTypesQuery, useListBedTypesQuery, useCreateBedTypeMutation, useUpdateBedTypeMutation, useUpdateBedTypeStatusMutation, useCreateRoomTypeMutation, useUpdateRoomTypeStatusMutation, useUploadRoomTypeImageMutation, useRemoveRoomTypeImageMutation } = roomsApi

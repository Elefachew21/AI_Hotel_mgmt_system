import { baseApi } from '../../services/api/baseApi'

const makeMenuForm = ({ values, file, removeImage = false }) => {
  const body = new FormData()
  body.append('name', values.name)
  if (values.description.trim()) body.append('description', values.description)
  body.append('category', values.category)
  body.append('price', values.price)
  if (values.isActive !== undefined) body.append('isActive', String(values.isActive))
  if (values.isAvailable !== undefined) body.append('isAvailable', String(values.isAvailable))
  if (file) body.append('image', file)
  if (removeImage) body.append('removeImage', 'true')
  return body
}

export const restaurantApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listMenuItems: builder.query({
      query: () => '/restaurant/menu-items',
      providesTags: ['MenuItem'],
    }),
    createMenuItem: builder.mutation({
      query: ({ values, file }) => ({ url: '/restaurant/menu-items', method: 'POST', body: makeMenuForm({ values, file }) }),
      invalidatesTags: ['MenuItem', 'PublicContent'],
    }),
    updateMenuItem: builder.mutation({
      query: ({ id, values, file, removeImage }) => ({ url: `/restaurant/menu-items/${id}`, method: 'PATCH', body: makeMenuForm({ values, file, removeImage }) }),
      invalidatesTags: ['MenuItem', 'PublicContent'],
    }),
    updateMenuItemAvailability: builder.mutation({
      query: ({ id, isAvailable }) => ({ url: `/restaurant/menu-items/${id}/availability`, method: 'PATCH', body: { isAvailable } }),
      invalidatesTags: ['MenuItem'],
    }),
  }),
})

export const { useListMenuItemsQuery, useCreateMenuItemMutation, useUpdateMenuItemMutation, useUpdateMenuItemAvailabilityMutation } = restaurantApi

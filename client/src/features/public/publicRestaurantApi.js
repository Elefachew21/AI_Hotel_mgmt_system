import { baseApi } from '../../services/api/baseApi'

export const publicRestaurantApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicMenu: builder.query({
      query: () => '/public/restaurant/menu',
      providesTags: ['PublicContent'],
    }),
  }),
})

export const { useGetPublicMenuQuery } = publicRestaurantApi

import { baseApi } from '../../services/api/baseApi'

export const publicRestaurantApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicMenu: builder.query({
      query: () => '/public/restaurant/menu',
      providesTags: ['PublicContent'],
    }),
    getPublicRestaurantTableReservation: builder.query({ query: (token) => `/public/restaurant/reservations/${token}` }),
  }),
})

export const { useGetPublicMenuQuery, useGetPublicRestaurantTableReservationQuery } = publicRestaurantApi

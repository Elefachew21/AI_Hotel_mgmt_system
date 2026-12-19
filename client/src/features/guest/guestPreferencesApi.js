import { baseApi } from '../../services/api/baseApi'

export const guestPreferencesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getGuestPreferences: builder.query({ query: () => '/guest/preferences', providesTags: ['Auth'] }),
    updateGuestPreferences: builder.mutation({ query: (body) => ({ url: '/guest/preferences', method: 'PATCH', body }), invalidatesTags: ['Auth'] }),
  }),
})

export const { useGetGuestPreferencesQuery, useUpdateGuestPreferencesMutation } = guestPreferencesApi

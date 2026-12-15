
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import { setTokens, clearAuth } from '../../features/auth/authSlice'
import {
  getRefreshToken,
  setRefreshToken,
} from './tokenStorage'
import { API_BASE_URL } from './apiConfig'

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,

  prepareHeaders: (headers, { getState }) => {
    const accessToken = getState().auth?.accessToken

    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`)
    }

    return headers
  },
})

let refreshPromise = null

const baseQueryWithReauth = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions)

  const isAuthenticationRequest =
    args.url === '/auth/login' || args.url === '/auth/register' ||
    args.url === '/auth/verify-email' || args.url === '/auth/refresh'

  if (result.error?.status === 401 && !isAuthenticationRequest) {
    const refreshToken = getRefreshToken()

    if (!refreshToken) {
      return result
    }

    if (!refreshPromise) {
      refreshPromise = rawBaseQuery(
        {
          url: '/auth/refresh',
          method: 'POST',
          body: { refreshToken },
        },
        api,
        extraOptions,
      )
        .then((refreshResult) => refreshResult.data || null)
        .finally(() => {
          refreshPromise = null
        })
    }

    const refreshedData = await refreshPromise

    if (refreshedData?.accessToken && refreshedData?.refreshToken) {
      api.dispatch(
        setTokens({
          accessToken: refreshedData.accessToken,
        }),
      )

      setRefreshToken(refreshedData.refreshToken)

      result = await rawBaseQuery(args, api, extraOptions)
    } else {
      api.dispatch(clearAuth())
      setRefreshToken(null)
    }
  }

  return result
}

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,

  tagTypes: [
    'Auth',
    'User',
    'Role',
    'StaffCreationPolicy',
    'Room',
    'RoomType',
    'BedType',
    'Reservation',
    'GroupReservation',
    'Customer',
    'HousekeepingTask',
    'MaintenanceRequest',
    'Folio',
    'DashboardSummary',
    'GuestReservation',
    'MenuItem',
    'PublicContent',
    'InventoryItem',
    'InventorySupplier',
    'StockMovement',
    'Kitchen',
    'Notification',
    'RestaurantTable',
    'PublicRestaurantOrder',
    'PublicRestaurantBill',
    'Inquiry',
    'PublicContact',
    'PublicReview',
  ],

  endpoints: () => ({}),
})

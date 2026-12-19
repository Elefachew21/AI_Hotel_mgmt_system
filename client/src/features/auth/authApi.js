
import { baseApi } from '../../services/api/baseApi'
import {
  getRefreshToken,
  setRefreshToken,
} from '../../services/api/tokenStorage'
import {
  setTokens,
  setProfile,
  clearAuth,
} from './authSlice'

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation({
      query: (credentials) => ({
        url: '/auth/login',
        method: 'POST',
        body: credentials,
      }),
    }),

    register: builder.mutation({
      query: (details) => ({
        url: '/auth/register',
        method: 'POST',
        body: details,
      }),
    }),

    verifyEmail: builder.mutation({
      query: (details) => ({
        url: '/auth/verify-email',
        method: 'POST',
        body: details,
      }),
    }),

    forgotPassword: builder.mutation({
      query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }),
    }),

    resetPassword: builder.mutation({
      query: (body) => ({ url: '/auth/reset-password', method: 'POST', body }),
    }),

    getMe: builder.query({
      query: () => '/auth/me',

      providesTags: ['Auth'],

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(setProfile(data.data))
        } catch {
          // The calling component handles the query error.
        }
      },
    }),

    updateMe: builder.mutation({
      query: (body) => ({ url: '/auth/me', method: 'PATCH', body }),
      invalidatesTags: ['Auth'],
      async onQueryStarted(_, { dispatch, getState, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          // PATCH /me intentionally returns only the editable profile. Preserve
          // the existing authorization snapshot until the invalidated /me query
          // refreshes it; otherwise staff briefly become role-less and the
          // workspace guard redirects them to /forbidden after a successful save.
          const currentAuth = getState().auth
          dispatch(setProfile({ user: data.data.user, role: currentAuth.role, permissions: currentAuth.permissions }))
        } catch { /* caller displays the failure */ }
      },
    }),

    changePassword: builder.mutation({
      query: (body) => ({ url: '/auth/change-password', method: 'PATCH', body }),
    }),

    refresh: builder.mutation({
      query: () => ({
        url: '/auth/refresh',
        method: 'POST',
        body: {
          refreshToken: getRefreshToken(),
        },
      }),

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled

          dispatch(setTokens({
            accessToken: data.accessToken,
          }))

          setRefreshToken(data.refreshToken)
        } catch {
          dispatch(clearAuth())
          setRefreshToken(null)
        }
      },
    }),

    logout: builder.mutation({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
        body: {
          refreshToken: getRefreshToken(),
        },
      }),
    }),

    logoutAll: builder.mutation({
      query: () => ({
        url: '/auth/logout-all',
        method: 'POST',
      }),
    }),
  }),
})

export const {
  useLoginMutation,
  useRegisterMutation,
  useVerifyEmailMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useGetMeQuery,
  useLazyGetMeQuery,
  useUpdateMeMutation,
  useChangePasswordMutation,
  useRefreshMutation,
  useLogoutMutation,
  useLogoutAllMutation,
} = authApi

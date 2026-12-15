
import { createSlice } from '@reduxjs/toolkit'

const initialState = {
  accessToken: null,
  user: null,
  role: null,
  permissions: [],
  isAuthenticated: false,
  isInitializing: true,
}

const authSlice = createSlice({
  name: 'auth',
  initialState,

  reducers: {
    setCredentials: (state, action) => {
      const { accessToken, user } = action.payload

      state.accessToken = accessToken
      state.user = user
      state.role = user?.role ? { name: user.role } : null
      state.isAuthenticated = Boolean(accessToken)
    },

    setTokens: (state, action) => {
      state.accessToken = action.payload.accessToken
      state.isAuthenticated = Boolean(action.payload.accessToken)
    },

    setProfile: (state, action) => {
      const { user, role, permissions } = action.payload

      state.user = user
      state.role = role
      state.permissions = permissions || []
    },

    setInitializing: (state, action) => {
      state.isInitializing = action.payload
    },

    clearAuth: () => ({
      ...initialState,
      isInitializing: false,
    }),
  },
})

export const {
  setCredentials,
  setTokens,
  setProfile,
  setInitializing,
  clearAuth,
} = authSlice.actions

export default authSlice.reducer


import { useEffect, useRef } from 'react'
import { useDispatch } from 'react-redux'
import { authApi } from './authApi'
import {
  clearAuth,
  setInitializing,
} from './authSlice'
import {
  getRefreshToken,
  removeRefreshToken,
} from '../../services/api/tokenStorage'

export default function AuthInitializer({ children }) {
  const dispatch = useDispatch()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return

    started.current = true

    const restoreSession = async () => {
      const refreshToken = getRefreshToken()

      if (!refreshToken) {
        dispatch(setInitializing(false))
        return
      }

      try {
        await dispatch(
          authApi.endpoints.refresh.initiate(),
        ).unwrap()

        await dispatch(
          authApi.endpoints.getMe.initiate(undefined, {
            forceRefetch: true,
          }),
        ).unwrap()
      } catch (error) {
        dispatch(clearAuth())
        if (error?.status === 401 || error?.status === 403) removeRefreshToken()
      } finally {
        dispatch(setInitializing(false))
      }
    }

    restoreSession()
  }, [dispatch])

  return children
}

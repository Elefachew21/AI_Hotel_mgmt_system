
const REFRESH_TOKEN_KEY = 'refreshToken'

export const getRefreshToken = () => {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY)
}

export const setRefreshToken = (token) => {
  if (token) {
    sessionStorage.setItem(REFRESH_TOKEN_KEY, token)
  } else {
    sessionStorage.removeItem(REFRESH_TOKEN_KEY)
  }
}

export const removeRefreshToken = () => {
  sessionStorage.removeItem(REFRESH_TOKEN_KEY)
}

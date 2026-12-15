import { Provider } from 'react-redux'
import { RouterProvider } from 'react-router-dom'
import { store } from '../store'
import { router } from '../router'
import AuthInitializer from '../../features/auth/AuthInitializer'
import { I18nProvider } from '../../i18n'

export default function AppProviders() {
  return (
    <I18nProvider>
      <Provider store={store}>
        <AuthInitializer>
          <RouterProvider router={router} />
        </AuthInitializer>
      </Provider>
    </I18nProvider>
  )
}

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { LANGUAGE_STORAGE_KEY, resources, supportedLanguages } from './resources'
import { filterResources } from './filterResources'
import { roomResources } from './roomResources'
import { roomAssignmentResources } from './roomAssignmentResources'
import { reservationResources } from './reservationResources'
import { roomWorkflowResources } from './roomWorkflowResources'
import { roomTypeResources } from './roomTypeResources'
import { bedTypeResources } from './bedTypeResources'
import { reservationCrudResources } from './reservationCrudResources'
import { publicResources } from './publicResources'
import { housekeepingResources } from './housekeepingResources'
import { maintenanceResources } from './maintenanceResources'
import { financeResources } from './financeResources'
import { financeActionResources } from './financeActionResources'
import { reservationLifecycleResources } from './reservationLifecycleResources'
import { dashboardResources } from './dashboardResources'
import { publicContentResources } from './publicContentResources'
import { dashboardSummaryResources } from './dashboardSummaryResources'
import { dashboardRoleResources } from './dashboardRoleResources'
import { reportsResources } from './reportsResourcesClean'
import { guestReservationResources } from './guestReservationResources'
import { roomTypeMediaResources } from './roomTypeMediaResources'
import { restaurantMenuResources } from './restaurantMenuResources'
import { contentResources } from './contentResources'
import { restaurantContentResources } from './restaurantContentResources'
import { galleryResources } from './galleryResources'
import { guestBookingResources } from './guestBookingResources'
import { auditResources } from './auditResources'
import { groupReservationResources } from './groupReservationResources'
import { inventoryResources } from './inventoryResources'
import { customerResources } from './customerResources'
import { customerActionResources } from './customerActionResources'
import { paymentReturnResources } from './paymentReturnResources'
import { reservationWorkspaceResources } from './reservationWorkspaceResources'
import { kitchenResources } from './kitchenResources'
import { roleResources } from './roleResources'
import { staffProfileResources } from './staffProfileResources'
import { staffSettingsResources } from './staffSettingsResources'
import { delegationResources } from './delegationResources'
import { waiterResources } from './waiterResources'
import { authRecoveryResources } from './authRecoveryResources'
import { groupWorkspaceResources } from './groupWorkspaceResources'
import { contactResources } from './contactResources'
import { reviewResources } from './reviewResources'
import { restaurantReviewResources } from './restaurantReviewResources'
import { inquiryResources } from './inquiryResources'
import { guestPreferencesResources } from './guestPreferencesResources'
import { guestPortalResources } from './guestPortalResources'
import { guestProfileResources } from './guestProfileResources'
import { publicRestaurantResources } from './publicRestaurantResources'
import { seoResources } from './seoResources'
import { restaurantReservationResources } from './restaurantReservationResources'

const I18nContext = createContext(null)
const getValue = (source, path) => path.split('.').reduce((value, key) => value?.[key], source)
const resourceOrder = [restaurantReservationResources, seoResources, publicRestaurantResources, guestPortalResources, reportsResources, reviewResources, restaurantReviewResources, contactResources, authRecoveryResources, waiterResources, delegationResources, staffSettingsResources, roleResources, staffProfileResources, kitchenResources, reservationWorkspaceResources, paymentReturnResources, customerActionResources, customerResources, inventoryResources, guestReservationResources, guestPreferencesResources, groupReservationResources, roomTypeMediaResources, restaurantMenuResources, contentResources, restaurantContentResources, galleryResources, filterResources, roomResources, roomAssignmentResources, roomWorkflowResources, roomTypeResources, bedTypeResources, reservationCrudResources, reservationResources, reservationLifecycleResources, dashboardResources, dashboardSummaryResources, publicContentResources, publicResources, housekeepingResources, maintenanceResources, financeResources, financeActionResources]
resourceOrder.unshift(groupWorkspaceResources)
resourceOrder.unshift(inquiryResources)
resourceOrder.unshift(dashboardRoleResources)
resourceOrder.unshift(guestBookingResources)
resourceOrder.unshift(auditResources)
resourceOrder.unshift(guestProfileResources)
const getInitialLanguage = () => { let storedLanguage = null; try { storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY) } catch { /* storage may be unavailable */ }; const language = supportedLanguages.includes(storedLanguage) ? storedLanguage : 'en'; if (typeof document !== 'undefined') document.documentElement.lang = language; return language }

export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(getInitialLanguage)
  const setLanguage = useCallback((nextLanguage) => { const next = supportedLanguages.includes(nextLanguage) ? nextLanguage : 'en'; try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next) } catch { /* continue without persistence */ }; document.documentElement.lang = next; setLanguageState(next) }, [])
  const translate = useCallback((key, values = {}) => {
    const sources = [resources[language]?.common, ...resourceOrder.map((resource) => resource[language]), resources.en.common, ...resourceOrder.map((resource) => resource.en)]
    const value = sources.map((source) => getValue(source, key)).find((candidate) => candidate !== undefined) ?? key
    return typeof value === 'string' ? value.replace(/{{\s*(\w+)\s*}}/g, (_, name) => values[name] ?? '') : value
  }, [language])
  const contextValue = useMemo(() => ({ language, setLanguage, t: translate }), [language, setLanguage, translate])
  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTranslation() { const context = useContext(I18nContext); if (!context) throw new Error('useTranslation must be used inside I18nProvider'); return context }

import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import ProtectedRoute from '../features/auth/ProtectedRoute';
import PublicHomePage from '../features/public/pages/PublicHomePage';
import StaffWorkspaceRoute from '../features/auth/StaffWorkspaceRoute';
import StaffWorkspaceLayout from '../features/staff/layouts/StaffWorkspaceLayout';
import SeoRouteLayout from '../seo/SeoRouteLayout';

const lazyPage = (loader) => lazy(loader)
const lazyNamedPage = (loader, exportName) => lazy(() => loader().then((module) => ({ default: module[exportName] })))

const LoginPage = lazyPage(() => import('../features/auth/pages/LoginPage'))
const RegisterPage = lazyPage(() => import('../features/auth/pages/RegisterPage'))
const VerifyEmailPage = lazyPage(() => import('../features/auth/pages/VerifyEmailPage'))
const ForgotPasswordPage = lazyPage(() => import('../features/auth/pages/ForgotPasswordPage'))
const ResetPasswordPage = lazyPage(() => import('../features/auth/pages/ResetPasswordPage'))
const DashboardPage = lazyPage(() => import('../features/dashboard/pages/DashboardPage'))
const UsersPage = lazyPage(() => import('../features/rbac/pages/UsersPage'))
const RolesPage = lazyPage(() => import('../features/rbac/pages/RolesPage'))
const DelegationPoliciesPage = lazyPage(() => import('../features/rbac/pages/DelegationPoliciesPage'))
const StaffCreationPoliciesPage = lazyPage(() => import('../features/rbac/pages/StaffCreationPoliciesPage'))
const PublicRoomsPage = lazyPage(() => import('../features/public/pages/PublicRoomsPage'))
const PublicRestaurantPage = lazyPage(() => import('../features/public/pages/PublicRestaurantPage'))
const PublicAboutPage = lazyPage(() => import('../features/public/pages/PublicAboutPage'))
const PublicFoodPage = lazyPage(() => import('../features/public/pages/PublicFoodPage'))
const PublicRestaurantOrderPage = lazyPage(() => import('../features/public/pages/PublicRestaurantOrderPage'))
const PublicRestaurantReservationPage = lazyPage(() => import('../features/public/pages/PublicRestaurantReservationPage'))
const PublicRestaurantCheckoutPage = lazyPage(() => import('../features/public/pages/PublicRestaurantCheckoutPage'))
const PublicRestaurantOrderingPage = lazyPage(() => import('../features/public/pages/PublicRestaurantOrderingPage'))
const RestaurantTablesPage = lazyPage(() => import('../features/restaurant/pages/RestaurantTablesPage'))
const RestaurantReservationsPage = lazyPage(() => import('../features/restaurant/pages/RestaurantReservationsPage'))
const RestaurantWaiterAssignmentsPage = lazyPage(() => import('../features/restaurant/pages/RestaurantWaiterAssignmentsPage'))
const RecipeManagementPage = lazyPage(() => import('../features/restaurant/pages/RecipeManagementPage'))
const PublicContentPage = lazyPage(() => import('../features/public/pages/PublicContentPage'))
const PublicGalleryPage = lazyPage(() => import('../features/public/pages/PublicGalleryPage'))
const PublicContactPage = lazyPage(() => import('../features/public/pages/PublicContactPage'))
const PublicReviewsPage = lazyPage(() => import('../features/public/pages/PublicReviewsPage'))
const PublicInquiryPage = lazyPage(() => import('../features/public/pages/PublicInquiryPage'))
const PublicNotFoundPage = lazyPage(() => import('../features/public/pages/PublicNotFoundPage'))
const GuestPortalLayout = lazyPage(() => import('../features/guest/layouts/GuestPortalLayout'))
const GuestDashboardPage = lazyPage(() => import('../features/guest/pages/GuestDashboardPage'))
const GuestProfilePage = lazyPage(() => import('../features/guest/pages/GuestProfilePage'))
const GuestReservationsPage = lazyPage(() => import('../features/guest/pages/GuestReservationsPage'))
const GuestBookingPage = lazyPage(() => import('../features/guest/pages/GuestBookingPage'))
const GuestPreferencesPage = lazyPage(() => import('../features/guest/pages/GuestPreferencesPage'))
const ChapaReturnPage = lazyPage(() => import('../features/guest/pages/ChapaReturnPage'))
const GroupChapaReturnPage = lazyPage(() => import('../features/finance/pages/GroupChapaReturnPage'))
const StaffChapaReturnPage = lazyPage(() => import('../features/finance/pages/StaffChapaReturnPage'))
const RestaurantChapaReturnPage = lazyPage(() => import('../features/guest/pages/RestaurantChapaReturnPage'))
const RoomsPage = lazyPage(() => import('../features/rooms/pages/RoomsPage'))
const ReservationsPage = lazyPage(() => import('../features/reservations/pages/ReservationsPage'))
const GroupReservationsPage = lazyPage(() => import('../features/reservations/pages/GroupReservationsPage'))
const RoomTypesPage = lazyPage(() => import('../features/rooms/pages/RoomTypesPage'))
const BedTypesPage = lazyPage(() => import('../features/rooms/pages/BedTypesPage'))
const HousekeepingPage = lazyPage(() => import('../features/housekeeping/pages/HousekeepingPage'))
const MaintenancePage = lazyPage(() => import('../features/maintenance/pages/MaintenancePage'))
const FinancePage = lazyPage(() => import('../features/finance/pages/FinancePage'))
const PaymentVerificationPage = lazyPage(() => import('../features/finance/pages/PaymentVerificationPage'))
const RestaurantMenuPage = lazyPage(() => import('../features/restaurant/pages/RestaurantMenuPage'))
const KitchenPage = lazyPage(() => import('../features/restaurant/pages/KitchenPage'))
const WaiterPage = lazyPage(() => import('../features/restaurant/pages/WaiterPage'))
const ContentManagementPage = lazyPage(() => import('../features/content/pages/ContentManagementPage'))
const InventoryPage = lazyPage(() => import('../features/inventory/pages/InventoryPage'))
const ReportsPage = lazyPage(() => import('../features/reports/pages/ReportsDashboardPage'))
const CustomersPage = lazyPage(() => import('../features/customers/pages/CustomersPage'))
const AuditHistoryPage = lazyPage(() => import('../features/audit/pages/AuditHistoryPage'))
const InquiryManagementPage = lazyPage(() => import('../features/staff/pages/InquiryManagementPage'))
const ReviewModerationPage = lazyPage(() => import('../features/staff/pages/ReviewModerationPage'))
const GuestReviewsPage = lazyPage(() => import('../features/guest/pages/GuestReviewsPage'))
const StaffPreferencesPage = lazyNamedPage(() => import('../features/staff/pages/StaffAccountPage'), 'StaffPreferencesPage')
const StaffSettingsPage = lazyNamedPage(() => import('../features/staff/pages/StaffAccountPage'), 'StaffSettingsPage')

const legacyStaffRedirects = [
  '/room-types',
  '/reservations',
  '/users',
  '/roles',
  '/staff-creation-policies',
];
const publicSections = [
  'about',
  'rooms',
  'restaurant',
  'food',
  'facilities',
  'services',
  'gallery',
  'contact',
  'reviews',
];

const routeDefinitions = [
  { path: '/', element: <PublicHomePage /> },
  { path: '/home', element: <Navigate to="/" replace /> },
  ...publicSections.map((section) => ({
    path: `/${section}`,
    element:
      section === 'rooms' ? (
        <PublicRoomsPage />
      ) : section === 'restaurant' ? (
        <PublicRestaurantPage />
      ) : section === 'food' ? (
        <PublicFoodPage />
      ) : section === 'about' ? (
        <PublicAboutPage />
      ) : section === 'facilities' ? (
        <PublicContentPage resource="facilities" />
      ) : section === 'services' ? (
        <PublicContentPage resource="services" />
      ) : section === 'gallery' ? (
        <PublicGalleryPage />
      ) : (
        section === 'contact' ? <PublicContactPage /> : <PublicReviewsPage />
      ),
  })),
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/verify-email', element: <VerifyEmailPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    path: '/forbidden',
    element: (
      <main className="flex min-h-screen items-center justify-center">
        <h1>403 - You do not have permission to access this page.</h1>
      </main>
    ),
  },
  { path: '/payment/chapa/return', element: <ChapaReturnPage /> },
  { path: '/group-payment/chapa/return', element: <GroupChapaReturnPage /> },
  { path: '/staff-payment/chapa/return', element: <StaffChapaReturnPage /> },
  {
    path: '/restaurant/payment/chapa/return',
    element: <RestaurantChapaReturnPage />,
  },
  {
    path: '/restaurant/checkout/:token',
    element: <PublicRestaurantCheckoutPage />,
  },
  { path: '/restaurant/orders/:token', element: <PublicRestaurantOrderPage /> },
  { path: '/restaurant/reservations/:token', element: <PublicRestaurantReservationPage /> },
  { path: '/inquiries/:reference', element: <PublicInquiryPage /> },
  {
    path: '/restaurant/order/:tableToken',
    element: <PublicRestaurantOrderingPage />,
  },
  {
    element: <ProtectedRoute requiredRole="GUEST" />,
    children: [{ path: '/book', element: <GuestBookingPage /> }],
  },
  {
    element: <ProtectedRoute requiredRole="GUEST" />,
    children: [
      {
        element: <GuestPortalLayout />,
        children: [
          { path: '/guest', element: <GuestDashboardPage /> },
          { path: '/guest/reservations', element: <GuestReservationsPage /> },
          {
            path: '/guest/reservations/:id',
            element: <GuestReservationsPage />,
          },
          { path: '/guest/book', element: <GuestBookingPage /> },
          { path: '/guest/profile', element: <GuestProfilePage /> },
          { path: '/guest/reviews', element: <GuestReviewsPage /> },
          { path: '/guest/preferences', element: <GuestPreferencesPage /> },
        ],
      },
    ],
  },

  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <StaffWorkspaceRoute />,
        children: [
          {
            element: <StaffWorkspaceLayout />,
            children: [
              { path: '/staff', element: <DashboardPage /> },
              { path: '/staff/profile', element: <GuestProfilePage staffMode /> },
              { path: '/staff/preferences', element: <StaffPreferencesPage /> },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['settings:read']} />
                ),
                children: [
                  { path: '/staff/settings', element: <StaffSettingsPage /> },
              { element: <ProtectedRoute requiredPermissions={['roles:manage-permissions']} />, children: [{ path: '/staff/delegation-policies', element: <DelegationPoliciesPage /> }] },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['customers:read']} />
                ),
                children: [
                  { path: '/staff/customers', element: <CustomersPage /> },
                ],
              },
              {
                element: <ProtectedRoute requiredPermissions={['inquiries:read']} />,
                children: [{ path: '/staff/inquiries', element: <InquiryManagementPage /> }],
              },
              {
                element: <ProtectedRoute requiredPermissions={['reviews:moderate']} />,
                children: [{ path: '/staff/reviews', element: <ReviewModerationPage /> }],
              },
              {
                element: (
                  <ProtectedRoute
                    requiredPermissions={['inventory:items:read']}
                  />
                ),
                children: [
                  { path: '/staff/inventory', element: <InventoryPage /> },
                ],
              },
              { element: <ProtectedRoute requiredAnyPermissions={['folios:read', 'payments:create', 'inventory:items:read', 'inventory:movements:read']} />, children: [{ path: '/staff/reports', element: <ReportsPage /> }, { path: '/staff/reports/revenue', element: <ReportsPage view="revenue" /> }, { path: '/staff/reports/inventory', element: <ReportsPage view="inventory" /> }] },
              { element: <ProtectedRoute requiredPermissions={['reports:sentiment:read']} />, children: [{ path: '/staff/reports/sentiment', element: <ReportsPage view="sentiment" /> }] },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['room-types:read']} />
                ),
                children: [
                  { path: '/staff/room-types', element: <RoomTypesPage /> },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredAnyPermissions={['bed-types:read', 'bed-types:create', 'bed-types:update']} />
                ),
                children: [
                  { path: '/staff/bed-types', element: <BedTypesPage /> },
                ],
              },
              {
                element: <ProtectedRoute requiredPermissions={['restaurant:manage']} />,
                children: [
                  {
                    path: '/staff/restaurant/tables',
                    element: <RestaurantTablesPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredAnyPermissions={['restaurant:manage', 'restaurant:waiter:serve']} />
                ),
                children: [
                  {
                    path: '/staff/restaurant/reservations',
                    element: <RestaurantReservationsPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['restaurant:waiters:assign']} />
                ),
                children: [
                  {
                    path: '/staff/restaurant/waiters',
                    element: <RestaurantWaiterAssignmentsPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['restaurant:manage']} />
                ),
                children: [
                  {
                    path: '/staff/restaurant/recipes',
                    element: <RecipeManagementPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['reservations:read']} />
                ),
                children: [
                  {
                    path: '/staff/reservations',
                    element: <ReservationsPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['group-reservations:read']} />
                ),
                children: [
                  { path: '/staff/group-reservations', element: <GroupReservationsPage /> },
                  { path: '/staff/group-reservations/:groupId', element: <GroupReservationsPage /> },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['group-reservations:create']} />
                ),
                children: [{ path: '/staff/group-reservations/new', element: <GroupReservationsPage /> }],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['rooms:read']} />
                ),
                children: [{ path: '/staff/rooms', element: <RoomsPage /> }],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['restaurant:manage']} />
                ),
                children: [
                  {
                    path: '/staff/restaurant',
                    element: <RestaurantMenuPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['kitchen:kots:read']} />
                ),
                children: [
                  { path: '/staff/kitchen', element: <KitchenPage /> },
                ],
              },
              {
                element: (
                  <ProtectedRoute
                    requiredAnyPermissions={['restaurant:waiter:serve', 'restaurant:manage']}
                  />
                ),
                children: [{ path: '/staff/waiter', element: <WaiterPage /> }],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['content:manage']} />
                ),
                children: [
                  {
                    path: '/staff/content',
                    element: <ContentManagementPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['content:manage']} />
                ),
                children: [
                  {
                    path: '/staff/gallery',
                    element: (
                      <ContentManagementPage initialResource="gallery" />
                    ),
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute
                    requiredAnyPermissions={[
                      'housekeeping:read-all',
                      'housekeeping:start',
                      'housekeeping:complete',
                    ]}
                  />
                ),
                children: [
                  {
                    path: '/staff/housekeeping',
                    element: <HousekeepingPage />,
                  },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['maintenance:read']} />
                ),
                children: [
                  { path: '/staff/maintenance', element: <MaintenancePage /> },
                ],
              },
              {
                element: (
                  <ProtectedRoute
                    requiredAnyPermissions={['payments:create', 'folios:read']}
                  />
                ),
                children: [
                  { path: '/staff/finance', element: <FinancePage /> },
              { path: '/staff/finance/payment-verification', element: <PaymentVerificationPage /> },
                ],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['users:read']} />
                ),
                children: [{ path: '/staff/users', element: <UsersPage /> }],
              },
              {
                element: <ProtectedRoute requiredPermissions={['audit:read']} />,
                children: [{ path: '/staff/audit', element: <AuditHistoryPage /> }],
              },
              {
                element: (
                  <ProtectedRoute requiredPermissions={['roles:read']} />
                ),
                children: [{ path: '/staff/roles', element: <RolesPage /> }],
              },
              {
                element: <ProtectedRoute requiredRole="SUPER_ADMIN" />,
                children: [
                  {
                    path: '/staff/staff-creation-policies',
                    element: <StaffCreationPoliciesPage />,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  ...legacyStaffRedirects.map((path) => ({
    path,
    element: <Navigate to={`/staff${path}`} replace />,
  })),
  { path: '*', element: <PublicNotFoundPage /> },
];

export const router = createBrowserRouter([{ element: <SeoRouteLayout />, children: routeDefinitions }]);

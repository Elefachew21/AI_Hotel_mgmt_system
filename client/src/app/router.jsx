import { createBrowserRouter, Navigate } from 'react-router-dom';
import ProtectedRoute from '../features/auth/ProtectedRoute';
import LoginPage from '../features/auth/pages/LoginPage';
import RegisterPage from '../features/auth/pages/RegisterPage';
import VerifyEmailPage from '../features/auth/pages/VerifyEmailPage';
import ForgotPasswordPage from '../features/auth/pages/ForgotPasswordPage';
import ResetPasswordPage from '../features/auth/pages/ResetPasswordPage';
import DashboardPage from '../features/dashboard/pages/DashboardPage';
import UsersPage from '../features/rbac/pages/UsersPage';
import RolesPage from '../features/rbac/pages/RolesPage';
import DelegationPoliciesPage from '../features/rbac/pages/DelegationPoliciesPage';
import StaffCreationPoliciesPage from '../features/rbac/pages/StaffCreationPoliciesPage';
import PublicHomePage from '../features/public/pages/PublicHomePage';
import PublicRoomsPage from '../features/public/pages/PublicRoomsPage';
import PublicRestaurantPage from '../features/public/pages/PublicRestaurantPage';
import PublicAboutPage from '../features/public/pages/PublicAboutPage';
import PublicFoodPage from '../features/public/pages/PublicFoodPage';
import PublicRestaurantOrderPage from '../features/public/pages/PublicRestaurantOrderPage';
import PublicRestaurantReservationPage from '../features/public/pages/PublicRestaurantReservationPage';
import PublicRestaurantCheckoutPage from '../features/public/pages/PublicRestaurantCheckoutPage';
import PublicRestaurantOrderingPage from '../features/public/pages/PublicRestaurantOrderingPage';
import RestaurantTablesPage from '../features/restaurant/pages/RestaurantTablesPage';
import RestaurantReservationsPage from '../features/restaurant/pages/RestaurantReservationsPage';
import RestaurantWaiterAssignmentsPage from '../features/restaurant/pages/RestaurantWaiterAssignmentsPage';
import RecipeManagementPage from '../features/restaurant/pages/RecipeManagementPage';
import PublicContentPage from '../features/public/pages/PublicContentPage';
import PublicGalleryPage from '../features/public/pages/PublicGalleryPage';
import PublicContactPage from '../features/public/pages/PublicContactPage';
import PublicReviewsPage from '../features/public/pages/PublicReviewsPage';
import PublicInquiryPage from '../features/public/pages/PublicInquiryPage';
import StaffWorkspaceRoute from '../features/auth/StaffWorkspaceRoute';
import StaffWorkspaceLayout from '../features/staff/layouts/StaffWorkspaceLayout';
import GuestPortalLayout from '../features/guest/layouts/GuestPortalLayout';
import GuestDashboardPage from '../features/guest/pages/GuestDashboardPage';
import GuestProfilePage from '../features/guest/pages/GuestProfilePage';
import GuestReservationsPage from '../features/guest/pages/GuestReservationsPage';
import GuestBookingPage from '../features/guest/pages/GuestBookingPage';
import GuestPreferencesPage from '../features/guest/pages/GuestPreferencesPage';
import ChapaReturnPage from '../features/guest/pages/ChapaReturnPage';
import GroupChapaReturnPage from '../features/finance/pages/GroupChapaReturnPage';
import StaffChapaReturnPage from '../features/finance/pages/StaffChapaReturnPage';
import RestaurantChapaReturnPage from '../features/guest/pages/RestaurantChapaReturnPage';
import RoomsPage from '../features/rooms/pages/RoomsPage';
import ReservationsPage from '../features/reservations/pages/ReservationsPage';
import GroupReservationsPage from '../features/reservations/pages/GroupReservationsPage';
import RoomTypesPage from '../features/rooms/pages/RoomTypesPage';
import BedTypesPage from '../features/rooms/pages/BedTypesPage';
import HousekeepingPage from '../features/housekeeping/pages/HousekeepingPage';
import MaintenancePage from '../features/maintenance/pages/MaintenancePage';
import FinancePage from '../features/finance/pages/FinancePage';
import PaymentVerificationPage from '../features/finance/pages/PaymentVerificationPage';
import RestaurantMenuPage from '../features/restaurant/pages/RestaurantMenuPage';
import KitchenPage from '../features/restaurant/pages/KitchenPage';
import WaiterPage from '../features/restaurant/pages/WaiterPage';
import ContentManagementPage from '../features/content/pages/ContentManagementPage';
import InventoryPage from '../features/inventory/pages/InventoryPage';
import ReportsPage from '../features/reports/pages/ReportsDashboardPage';
import CustomersPage from '../features/customers/pages/CustomersPage';
import AuditHistoryPage from '../features/audit/pages/AuditHistoryPage';
import InquiryManagementPage from '../features/staff/pages/InquiryManagementPage';
import ReviewModerationPage from '../features/staff/pages/ReviewModerationPage';
import GuestReviewsPage from '../features/guest/pages/GuestReviewsPage';
import {
  StaffPreferencesPage,
  StaffSettingsPage,
} from '../features/staff/pages/StaffAccountPage';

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

export const router = createBrowserRouter([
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
                element: (
                  <ProtectedRoute requiredPermissions={['restaurant:manage']} />
                ),
                children: [
                  {
                    path: '/staff/restaurant/tables',
                    element: <RestaurantTablesPage />,
                  },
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
  { path: '*', element: <Navigate to="/" replace /> },
]);

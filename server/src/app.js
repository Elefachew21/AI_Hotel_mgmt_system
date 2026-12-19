import express from "express";
import cors from "cors";
import helmet from "helmet";
import authRoutes from "./routes/auth.routes.js";
import userRoutes from "./routes/user.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import roomRoutes from "./routes/room.routes.js";
import reservationRoutes from "./routes/reservation.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import folioRoutes from "./routes/folio.routes.js";
import publicRestaurantRoutes from "./routes/publicRestaurant.routes.js";
import   restaurantManagementRoutes from "./routes/restaurantManagement.routes.js";
import kitchenOrderTicketRoutes from "./routes/kitchenOrderTicket.routes.js";
import housekeepingTaskRoutes from "./routes/housekeeping.routes.js";
import roleRoutes from "./routes/role.routes.js";
import staffCreationPolicyRoutes from "./routes/staffCreationPolicy.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import maintenanceRoutes from "./routes/maintenance.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import chapaRoutes from "./routes/chapa.routes.js";
import groupReservationRoutes from "./routes/groupReservation.routes.js";
import { roomTypeRouter, bedTypeRouter } from "./routes/roomType.routes.js";
import publicRoomTypeRoutes from "./routes/publicRoomType.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
  import auditLogRoutes from "./routes/auditLog.routes.js";
import guestReservationRoutes from "./routes/guestReservation.routes.js";
import guestPreferencesRoutes from "./routes/guestPreferences.routes.js";
import contentRoutes from "./routes/content.routes.js";
import publicContentRoutes from "./routes/publicContent.routes.js";
import operationalSettingsRoutes from "./routes/operationalSettings.routes.js";
import publicPricingRoutes from "./routes/publicPricing.routes.js";
import inquiryRoutes from "./routes/inquiry.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { isDatabaseReady } from "./config/database.js";
const app = express();
app.use(helmet());
app.use(cors());
app.use(requestLogger);
app.use("/api", (req, res, next) => {
  if (req.path === "/" || isDatabaseReady()) return next();
  return res.status(503).json({ success: false, code: "DATABASE_UNAVAILABLE", message: "The service is temporarily unavailable. Please try again shortly." });
});
// Mounted before the global JSON parser so the webhook receives the exact raw bytes.
app.use("/api/payments/chapa", chapaRoutes);
app.use(express.json());
// Routes for authentication and Authorization
app.use("/api/auth", authRoutes);
// test route for authorization and authentication

// user routing API
app.use("/api/users", userRoutes);

app.get("/api", (req, res) => {
  res.send("Gethéva Hotel server is running");
});
// Customer API Routing
app.use("/api/customers",customerRoutes)
 
// Room API Routing
app.use("/api/rooms", roomRoutes);
app.use("/api/room-types", roomTypeRouter);
app.use("/api/public/room-types", publicRoomTypeRoutes);
app.use("/api/bed-types", bedTypeRouter);
// Reservation API Routing
app.use("/api/reservations", reservationRoutes);
app.use("/api/guest/reservations", guestReservationRoutes);
app.use("/api/guest/preferences", guestPreferencesRoutes);
app.use("/api/content", contentRoutes);
app.use("/api/public/content", publicContentRoutes);
app.use("/api/group-reservations", groupReservationRoutes);
//payment APIRouting 
app.use("/api/payments", paymentRoutes);
app.use("/api/folios", folioRoutes);

// Restaurant public API routing
app.use("/api/public/restaurant", publicRestaurantRoutes);
// Restaurant management API Routing
app.use("/api/restaurant", restaurantManagementRoutes);

// Kot related API Routing
app.use("/api/kitchen/kots", kitchenOrderTicketRoutes);
//housekeeping related API routing
app.use("/api/housekeeping", housekeepingTaskRoutes);
// role routing API
app.use("/api/roles", roleRoutes);
// staffcreationPolicy routing Base API
app.use("/api/staff-creation-policies", staffCreationPolicyRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/maintenance", maintenanceRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportsRoutes);
  app.use("/api/audit-logs", auditLogRoutes);
app.use("/api/operational-settings", operationalSettingsRoutes);
app.use("/api/public/pricing", publicPricingRoutes);
app.get("/api/public/payment-options", (req, res, next) => import("./controllers/alternativePayment.controller.js").then(({ options }) => options(req, res, next)));
app.use("/api/inquiries", inquiryRoutes);
app.use("/api/reviews", reviewRoutes);
//404 error handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Centralized error handler
app.use(errorHandler);

export default app;

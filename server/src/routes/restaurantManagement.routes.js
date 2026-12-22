import express from "express";

import {
  createTable,
  getTables,
  updateTable,
  regenerateTableToken,
  createMenu,
  getMenus,
  updateMenu,
  updateAvailability,
  updateRecipe,
  chargeOrderToFolio,
  menuImage,
} from "../controllers/restaurantManagement.controller.js";
import { assignRestaurantWaiter, listRestaurantAssignments, listRestaurantWaiters } from "../controllers/restaurantWorkflow.controller.js";
import { list as listTableReservations, update as updateTableReservation } from "../controllers/restaurantTableReservation.controller.js";
import { validateParams } from "../middleware/validateParams.js";
import {authenticate} from "../middleware/authenticate.js";
import { authorizeAnyPermission, authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { parseMenuImage } from "../middleware/menuUpload.js";

import {
  createRestaurantTableSchema,
  updateRestaurantTableSchema,
  tableParamsSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  menuItemParamsSchema,
  menuAvailabilitySchema,
  restaurantOrderParamsSchema,
  chargeRestaurantOrderSchema,
  recipeUpdateSchema,
  restaurantReservationIdParamsSchema, restaurantTableReservationUpdateSchema,
} from "../utils/validation/restaurant.validation.js";

const router = express.Router();

router.post(
  "/orders/:orderId/charge-to-folio",
  authenticate,
  authorizePermission("payments:create"),
  validateParams(restaurantOrderParamsSchema),
  validate(chargeRestaurantOrderSchema),
  chargeOrderToFolio,
);

router.use(authenticate);

router.get("/waiter-assignments", authorizePermission("restaurant:waiters:assign"), listRestaurantAssignments);
router.get("/waiters", authorizePermission("restaurant:waiters:assign"), listRestaurantWaiters);
router.post("/tables/:tableId/waiter", authorizePermission("restaurant:waiters:assign"), assignRestaurantWaiter);

router.get("/table-reservations", authorizeAnyPermission("restaurant:manage", "restaurant:waiter:serve"), listTableReservations);
router.patch("/table-reservations/:id", authorizeAnyPermission("restaurant:manage", "restaurant:waiter:serve"), validateParams(restaurantReservationIdParamsSchema), validate(restaurantTableReservationUpdateSchema), updateTableReservation);

router.use(authorizePermission("restaurant:manage"));

router.post(
  "/tables",
  validate(createRestaurantTableSchema),
  createTable
);

router.get(
  "/tables",
  getTables
);

router.patch(
  "/tables/:id",
  validateParams(tableParamsSchema),
  validate(updateRestaurantTableSchema),
  updateTable
);

router.post("/tables/:id/regenerate-token", validateParams(tableParamsSchema), regenerateTableToken);

router.post(
  "/menu-items",
  parseMenuImage,
  validate(createMenuItemSchema),
  createMenu
);

router.get(
  "/menu-items",
  getMenus
);

router.patch(
  "/menu-items/:id",
  validateParams(menuItemParamsSchema),
  parseMenuImage,
  validate(updateMenuItemSchema),
  updateMenu
);

router.get("/menu-items/:id/images/:assetId/:variant", menuImage);
router.get("/menu-items/:id/images/:assetId", menuImage);

router.patch(
  "/menu-items/:id/availability",
  validateParams(menuItemParamsSchema),
  validate(menuAvailabilitySchema),
  updateAvailability
);
router.patch("/menu-items/:id/recipe", validateParams(menuItemParamsSchema), validate(recipeUpdateSchema), updateRecipe);

export default router;

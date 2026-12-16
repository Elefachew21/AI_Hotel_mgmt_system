import express from "express";
import {
  getKots,
  getKot,
  startKotCooking,
  startKotPreparing,
  completeKot,
  cancelKitchenOrder,
  getChefs,
  acceptKitchenOrder,
  reassignKitchenOrder,
  updateKitchenOrderEstimate,
} from "../controllers/kitchenOrderTicket.controller.js";
import { serveKot } from "../controllers/restaurantWorkflow.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeAnyPermission, authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { validateParams } from "../middleware/validateParams.js";
import {
  kotParamsSchema,
  kotStatusQuerySchema,
  cancelKotSchema,
  reassignKotSchema,
  acceptKotSchema,
  updateKotEstimateSchema,
} from "../utils/validation/kitchenOrderTicket.validation.js";
const router = express.Router();
router.use(authenticate);
router.get("/", authorizeAnyPermission("kitchen:kots:read", "restaurant:waiter:serve", "restaurant:manage"), validate(kotStatusQuerySchema, "query"), getKots);
router.get("/chefs", authorizePermission("kitchen:kots:read"), getChefs);
router.get("/:id", authorizeAnyPermission("kitchen:kots:read", "restaurant:waiter:serve", "restaurant:manage"), validateParams(kotParamsSchema), getKot);
router.patch("/:id/accept", authorizePermission("kitchen:kots:accept"), validateParams(kotParamsSchema), validate(acceptKotSchema), acceptKitchenOrder);
router.patch("/:id/estimate", authorizePermission("kitchen:kots:accept"), validateParams(kotParamsSchema), validate(updateKotEstimateSchema), updateKitchenOrderEstimate);
router.patch("/:id/reassign", authorizePermission("kitchen:kots:reassign"), validateParams(kotParamsSchema), validate(reassignKotSchema), reassignKitchenOrder);
router.patch("/:id/cooking", authorizePermission("kitchen:kots:transition"), validateParams(kotParamsSchema), startKotCooking);
router.patch("/:id/preparing", authorizePermission("kitchen:kots:transition"), validateParams(kotParamsSchema), startKotPreparing);
router.patch("/:id/ready", authorizePermission("kitchen:kots:transition"), validateParams(kotParamsSchema), completeKot);
router.patch("/:id/served", authorizeAnyPermission("restaurant:waiter:serve", "restaurant:manage"), validateParams(kotParamsSchema), serveKot);
router.patch(
  "/:id/cancel",
  authorizePermission("kitchen:kots:cancel"),
  validateParams(kotParamsSchema),
  validate(cancelKotSchema),
  cancelKitchenOrder,
);
export default router;

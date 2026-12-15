import express from "express";

import {
  getPublicTable,
  getPublicMenu,
  getPublicMenuImage,
  startOrderSession,
  submitFoodOrder
} from "../controllers/publicRestaurant.controller.js";
import { getPublicOrderTracking, getPublicRestaurantBill, requestRestaurantBill } from "../controllers/restaurantWorkflow.controller.js";
import { submitRestaurant } from "../controllers/alternativePayment.controller.js";

import { validate } from "../middleware/validate.js";

import {
  tableTokenParamsSchema,
  createOrderSessionSchema,
  createFoodOrderSchema
} from "../utils/validation/restaurant.validation.js";

const router = express.Router();

router.get(
  "/tables/:token",
  validate(tableTokenParamsSchema, "params"),
  getPublicTable
);

router.get(
  "/menu",
  getPublicMenu
);
router.get("/menu-items/:id/images/:assetId/:variant", getPublicMenuImage);
router.get("/menu-items/:id/images/:assetId", getPublicMenuImage);

router.post(
  "/order-sessions",
  validate(createOrderSessionSchema),
  startOrderSession
);

router.get("/orders/:token", getPublicOrderTracking);
router.get("/bills/:token", getPublicRestaurantBill);
router.post("/bills/:token/request", requestRestaurantBill);
router.post("/bills/:token/alternative-payment", submitRestaurant);

router.post(
  "/orders",
  validate(createFoodOrderSchema),
  submitFoodOrder
);

export default router;

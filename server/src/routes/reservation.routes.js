import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { createReservationSchema, updateReservationSchema } from "../utils/validation/reservation.validation.js";
import { create, list, getOne, update } from "../controllers/reservation.controller.js";
//checkin  related import
import { validateParams } from "../middleware/validateParams.js";

import { checkInParamsSchema } from "../utils/validation/checkin.validation.js";

// reservation confirming related import
import { confirm } from "../controllers/confirmation.controller.js";
import { confirmReservationParamsSchema } from "../utils/validation/confirmation.validation.js";
import { checkIn } from "../controllers/checkin.controller.js";
// guest Checkout 
import { checkOutParamsSchema } from "../utils/validation/checkout.validation.js";
import { checkOut } from "../controllers/checkout.controller.js";

const router = express.Router();
router.get("/", authenticate, authorizePermission("reservations:read"), list);
//check in route
router.post("/", authenticate, authorizePermission("reservations:create"), validate(createReservationSchema), create);
router.get("/:id", authenticate, authorizePermission("reservations:read"), getOne);
router.patch("/:id", authenticate, authorizePermission("reservations:update"), validateParams(confirmReservationParamsSchema), validate(updateReservationSchema, { stripUnknown: false }), update);
router.post("/:id/check-in",
    authenticate,
    authorizePermission("reservations:check-in"),
     validateParams(checkInParamsSchema),
    checkIn
)
//confirmation route
router.post(
  "/:id/confirm",
  authenticate,
  authorizePermission("reservations:confirm"),
  validateParams(confirmReservationParamsSchema),
  confirm
);

// CheckOut route
router.post("/:id/check-out",
  authenticate,
  authorizePermission("reservations:check-out"),
  validateParams(checkOutParamsSchema),
  checkOut
)
export default router;

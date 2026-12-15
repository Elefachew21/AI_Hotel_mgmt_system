import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { validateParams } from "../middleware/validateParams.js";
import { confirmReservationParamsSchema } from "../utils/validation/confirmation.validation.js";
import { getOne, list, availability, create, cancel } from "../controllers/guestReservation.controller.js";
import { submitGuest } from "../controllers/alternativePayment.controller.js";
import { validate } from "../middleware/validate.js";
import { guestReservationSchema, guestAvailabilitySchema } from "../utils/validation/reservation.validation.js";
import { validateQuery } from "../middleware/validateQuery.js";

const router = express.Router();
router.get("/", authenticate, authorize("GUEST"), list);
router.get("/availability", authenticate, authorize("GUEST"), validateQuery(guestAvailabilitySchema), availability);
router.post("/", authenticate, authorize("GUEST"), validate(guestReservationSchema), create);
router.post("/:id/cancel", authenticate, authorize("GUEST"), validateParams(confirmReservationParamsSchema), cancel);
router.post("/:id/alternative-payment", authenticate, authorize("GUEST"), submitGuest);
router.get("/:id", authenticate, authorize("GUEST"), validateParams(confirmReservationParamsSchema), getOne);
export default router;

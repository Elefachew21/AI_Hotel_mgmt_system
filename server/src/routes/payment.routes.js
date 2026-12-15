import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { createPaymentSchema } from "../utils/validation/payment.validation.js";
import { createPayment } from "../controllers/payment.controller.js";
import * as alternative from "../controllers/alternativePayment.controller.js";

const router = express.Router();
router.get("/alternative/pending", authenticate, authorizePermission("payments:create"), alternative.pending);
router.patch("/alternative/:id/verify", authenticate, authorizePermission("payments:create"), alternative.verify);

router.post(
  "/",
  authenticate,
  authorizePermission("payments:create"),
  validate(createPaymentSchema),
  createPayment,
);

export default router;

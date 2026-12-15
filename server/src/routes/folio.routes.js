import express from "express";

import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validateParams } from "../middleware/validateParams.js";

import { getFolio } from "../controllers/folio.controller.js";

import { close } from "../controllers/folio.controller.js";

import {
  folioParamsSchema,
  reservationFolioParamsSchema
} from "../utils/validation/folio.validation.js";
const router = express.Router();

router.get(
  "/reservation/:reservationId",
  authenticate,
  authorizePermission("folios:read"),
  validateParams(reservationFolioParamsSchema),
  getFolio
);

router.post(
  "/:id/close",
  authenticate,
  authorizePermission("folios:close"),
  validateParams(folioParamsSchema),
  close
);

export default router;

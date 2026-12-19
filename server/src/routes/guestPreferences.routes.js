import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { guestPreferencesSchema } from "../utils/validation/guestPreferences.validation.js";
import * as controller from "../controllers/guestPreferences.controller.js";

const router = express.Router();
router.use(authenticate, authorize("GUEST"));
router.get("/", controller.get);
router.patch("/", validate(guestPreferencesSchema), controller.update);
export default router;

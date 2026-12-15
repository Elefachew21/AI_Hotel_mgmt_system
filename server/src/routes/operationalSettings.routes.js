import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import * as controller from "../controllers/operationalSettings.controller.js";
const router = express.Router();
router.get("/", authenticate, authorizePermission("settings:read"), controller.get);
router.patch("/", authenticate, authorizePermission("settings:update"), controller.update);
export default router;

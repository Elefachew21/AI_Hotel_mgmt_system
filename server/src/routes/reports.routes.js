import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeAnyPermission, authorizePermission } from "../middleware/authorize.js";
import * as controller from "../controllers/reports.controller.js";

const router = express.Router();
router.use(authenticate);
router.get("/overview", authorizeAnyPermission("folios:read", "payments:create", "inventory:items:read", "inventory:movements:read"), controller.overview);
router.get("/revenue", authorizeAnyPermission("folios:read", "payments:create"), controller.revenue);
router.get("/inventory", authorizeAnyPermission("inventory:items:read", "inventory:movements:read"), controller.inventory);
router.get("/sentiment", authorizePermission("reports:sentiment:read"), controller.sentiment);
export default router;

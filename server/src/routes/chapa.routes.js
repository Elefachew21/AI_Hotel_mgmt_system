import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorize, authorizePermission } from "../middleware/authorize.js";
import { initialize, initializeGuest, initializeRestaurant, restaurantReturnStatus, groupReturnStatus, staffReturnStatus, guestReturnStatus, callback, webhook } from "../controllers/chapa.controller.js";

const router = express.Router();

router.post("/webhook", express.raw({ type: "application/json", limit: "100kb" }), webhook);
// Chapa documents the transaction callback as a server-side GET with
// trx_ref/ref_id/status query parameters. It is intentionally not the
// browser return URL.
router.get("/callback", callback);
router.post("/initialize", express.json(), authenticate, authorizePermission("payments:create"), initialize);
router.post("/guest/initialize", express.json(), authenticate, authorize("GUEST"), initializeGuest);
router.get("/guest/return-status", authenticate, authorize("GUEST"), guestReturnStatus);
router.post("/restaurant/initialize", express.json(), initializeRestaurant);
router.get("/restaurant/return-status", restaurantReturnStatus);
router.get("/group/return-status", authenticate, authorizePermission("payments:create"), groupReturnStatus);
router.get("/staff/return-status", authenticate, authorizePermission("payments:create"), staffReturnStatus);

export default router;

import express from "express";
import { listPublicRoomTypes } from "../controllers/roomType.controller.js";
import { publicImage } from "../controllers/roomType.controller.js";

const router = express.Router();
router.get("/", listPublicRoomTypes);
router.get("/:id/images/:assetId/:variant", publicImage);

export default router;

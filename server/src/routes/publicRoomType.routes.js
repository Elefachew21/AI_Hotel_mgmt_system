import express from "express";
import { listPublicRoomTypes } from "../controllers/roomType.controller.js";
import { publicImage } from "../controllers/roomType.controller.js";
import { allowPublicImageEmbedding } from "../middleware/publicImageHeaders.js";

const router = express.Router();
router.get("/", listPublicRoomTypes);
router.get("/:id/images/:assetId/:variant", allowPublicImageEmbedding, publicImage);

export default router;

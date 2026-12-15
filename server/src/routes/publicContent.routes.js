import express from "express";
import * as controller from "../controllers/content.controller.js";

const router = express.Router();
router.get("/:resource", controller.publicList);
router.get("/:resource/:id/images/:assetId/:variant", controller.image);
export default router;

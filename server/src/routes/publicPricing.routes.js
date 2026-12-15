import express from "express";
import { publicPricing } from "../controllers/operationalSettings.controller.js";
const router = express.Router();
router.get("/", publicPricing);
export default router;

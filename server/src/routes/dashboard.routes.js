import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { summary } from "../controllers/dashboard.controller.js";

const router = express.Router();
router.get("/summary", authenticate, summary);

export default router;

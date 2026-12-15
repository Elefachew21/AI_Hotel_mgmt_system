import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { validateParams } from "../middleware/validateParams.js";
import { parseContentImage } from "../middleware/contentUpload.js";
import { createContentSchema, updateContentSchema, contentParamsSchema } from "../utils/validation/content.validation.js";
import * as controller from "../controllers/content.controller.js";

const router = express.Router();
router.use(authenticate, authorizePermission("content:manage"));
router.get("/:resource", controller.list);
router.post("/:resource", parseContentImage, validate(createContentSchema), controller.create);
router.patch("/:resource/:id", validateParams(contentParamsSchema), parseContentImage, validate(updateContentSchema), controller.update);
router.delete("/:resource/:id", validateParams(contentParamsSchema), controller.remove);
export default router;

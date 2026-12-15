import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { completeTask, startTask, listTasks, getTask, assignTask } from "../controllers/housekeeping.controller.js";
import { housekeepingTaskParamsSchema, housekeepingTaskAssignmentSchema, housekeepingTaskQuerySchema } from "../utils/validation/housekeepingTask.validatiojn.js";
import { validateParams } from "../middleware/validateParams.js";
import { validateQuery } from "../middleware/validateQuery.js";
const router = express.Router();
router.get("/", authenticate, validateQuery(housekeepingTaskQuerySchema), listTasks);
router.get("/:id", authenticate, validateParams(housekeepingTaskParamsSchema) , getTask);
router.patch("/:id/assignment", authenticate, authorizePermission("housekeeping:read-all"), validateParams(housekeepingTaskParamsSchema), validate(housekeepingTaskAssignmentSchema), assignTask);
router.patch(
  "/:id/start",
  authenticate,
  authorizePermission("housekeeping:start"),
  validateParams(housekeepingTaskParamsSchema),
  startTask
);
router.patch(
  "/:id/complete",
  authenticate,
  authorizePermission("housekeeping:complete"),
  validateParams(housekeepingTaskParamsSchema),
  completeTask
);


export default router;

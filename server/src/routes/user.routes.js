import express from "express";
import {
  listUsers,
  getUser,
  createStaffUser,
  updateStaffUser,
  listAssignableStaffRoles,
} from "../controllers/user.controller.js";

import { authenticate } from "../middleware/authenticate.js";
import { authorizeAnyPermission, authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import {
  createStaffSchema,
  updateStaffSchema,
} from "../utils/validation/auth.validation.js";
const router = express.Router();
router.post(
  "/",
  authenticate,
  authorizePermission("users:create-staff"),
  validate(createStaffSchema),
  createStaffUser,
);
router.get("/assignable-roles", authenticate, authorizeAnyPermission("users:create-staff", "users:change-role"), listAssignableStaffRoles);
router.get("/", authenticate, authorizePermission("users:read"), listUsers);
router.get("/:id", authenticate, authorizePermission("users:read"), getUser);
router.patch(
  "/:id/update",
  authenticate,
  authorizePermission("users:update"),
  validate(updateStaffSchema),
  updateStaffUser,
);

export default router;

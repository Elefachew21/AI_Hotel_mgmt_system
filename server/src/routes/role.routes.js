import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import {
  createRoleController,
  listRolesController,
  getRoleController,
  listPermissionsController,
  updateRolePermissionsController,
  updateRoleDetailsController,
  updateRoleStatusController,
} from "../controllers/role.controller.js";

import { getCurrentDelegationPolicyController, listDelegationPoliciesController, saveDelegationPolicyController } from "../controllers/delegationPolicy.controller.js";

const router = express.Router();
router.post(
  "/",
  authenticate,
  authorizePermission("roles:create"),
  createRoleController,
);

// Replace the permission assignments for an existing role.
router.patch(
  "/:id/permissions",
  authenticate,
  authorizePermission("roles:update"),
  updateRolePermissionsController,
);
router.patch("/:id/details", authenticate, authorizePermission("roles:update"), updateRoleDetailsController);

router.put(
  "/delegation-policies",
  authenticate,
  authorizePermission("roles:manage-permissions"),
  saveDelegationPolicyController,
);
router.get("/delegation-policies", authenticate, authorizePermission("roles:manage-permissions"), listDelegationPoliciesController);
router.get("/delegation-policies/current", authenticate, authorizePermission("roles:manage-permissions"), getCurrentDelegationPolicyController);

router.get(
  "/permissions/catalog",
  authenticate,
  authorizePermission("roles:read"),
  listPermissionsController,
);

router.get(
  "/",
  authenticate,
  authorizePermission("roles:read"),
  listRolesController,
);

router.get(
  "/:id",
  authenticate,
  authorizePermission("roles:read"),
  getRoleController,
);

router.patch(
  "/:id/status",
  authenticate,
  authorizePermission("roles:update"),
  updateRoleStatusController,
);

export default router;

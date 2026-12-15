import express from "express";
import {
  create,
  getOne,
  update,
  updateStatus,
  list,
  assignHousekeeperToRoom,
  uploadImages,
  removeImage,
  image,
} from "../controllers/room.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import {
  createRoomSchema,
  assignHousekeeperSchema,
  updateRoomSchema,
  updateRoomStatusSchema,
} from "../utils/validation/room.validation.js";
import { confirm } from "../controllers/confirmation.controller.js";
import { validateParams } from "../middleware/validateParams.js";
import { parseRoomImages } from "../middleware/roomUpload.js";

const router = express.Router();
router.post(
  "/create",
  authenticate,
  authorizePermission("rooms:create"),
  parseRoomImages,
  validate(createRoomSchema),
  create,
);
router.get("/list", authenticate, authorizePermission("rooms:read"), list);
router.get("/:id", authenticate, authorizePermission("rooms:read"), getOne);
router.patch(
  "/:id",
  authenticate,
  authorizePermission("rooms:update"),
  validate(updateRoomSchema),
  update,
);
router.post(
  "/:id/images",
  authenticate,
  authorizePermission("rooms:update"),
  parseRoomImages,
  uploadImages,
);
router.get("/:id/images/:assetId/:variant", authenticate, authorizePermission("rooms:read"), image);
router.get("/:id/images/:assetId", authenticate, authorizePermission("rooms:read"), image);
router.delete("/:id/images/:assetId", authenticate, authorizePermission("rooms:update"), removeImage);
router.patch(
  "/status/:id",
  authenticate,
  authorizePermission("rooms:update-status"),
  validate(updateRoomStatusSchema),
  updateStatus,
);
router.patch(
  "/:id/housekeeper",
  authenticate,
  authorizePermission("rooms:assign-housekeeper"),
  validate(assignHousekeeperSchema),
  assignHousekeeperToRoom,
);
export default router;

import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { createRoomTypeSchema, updateRoomTypeSchema, createBedTypeSchema, updateBedTypeSchema, updateStatusSchema } from "../utils/validation/roomType.validation.js";
import * as controller from "../controllers/roomType.controller.js";
import { parseOptionalRoomTypeImage, parseRoomTypeImage } from "../middleware/roomTypeUpload.js";

const roomTypeRouter = express.Router();
roomTypeRouter.use(authenticate);
roomTypeRouter.get("/", authorizePermission("room-types:read"), controller.listRoomTypes);
roomTypeRouter.get("/:id", authorizePermission("room-types:read"), controller.getRoomType);
roomTypeRouter.post("/", authorizePermission("room-types:create"), parseOptionalRoomTypeImage, validate(createRoomTypeSchema), controller.createRoomType);
roomTypeRouter.patch("/:id", authorizePermission("room-types:update"), validate(updateRoomTypeSchema), controller.updateRoomType);
roomTypeRouter.patch("/:id/status", authorizePermission("room-types:update"), validate(updateStatusSchema), controller.updateRoomTypeStatus);
roomTypeRouter.post("/:id/images", authorizePermission("room-types:update"), parseRoomTypeImage, controller.uploadImage);
roomTypeRouter.delete("/:id/image", authorizePermission("room-types:update"), controller.removeImage);
roomTypeRouter.delete("/:id/images/:assetId", authorizePermission("room-types:update"), controller.removeImage);
roomTypeRouter.get("/:id/images/:assetId/:variant", authorizePermission("room-types:read"), controller.image);

const bedTypeRouter = express.Router();
bedTypeRouter.use(authenticate);
bedTypeRouter.get("/", authorizePermission("bed-types:read"), controller.listBedTypes);
bedTypeRouter.get("/:id", authorizePermission("bed-types:read"), controller.getBedType);
bedTypeRouter.post("/", authorizePermission("bed-types:create"), validate(createBedTypeSchema), controller.createBedType);
bedTypeRouter.patch("/:id", authorizePermission("bed-types:update"), validate(updateBedTypeSchema), controller.updateBedType);
bedTypeRouter.patch("/:id/status", authorizePermission("bed-types:update"), validate(updateStatusSchema), controller.updateBedTypeStatus);

export { roomTypeRouter, bedTypeRouter };

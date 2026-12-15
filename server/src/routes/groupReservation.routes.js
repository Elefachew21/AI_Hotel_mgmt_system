import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { validateParams } from "../middleware/validateParams.js";
import { addMember, billing, cancel, create, createMaster, get, invoice, list, removeMember, transfer, transfers, updateBillingMode } from "../controllers/groupReservation.controller.js";
import { addGroupMemberSchema, createGroupReservationSchema, groupMemberParamsSchema, groupParamsSchema, reservationBillingParamsSchema, updateReservationBillingModeSchema } from "../utils/validation/groupReservation.validation.js";

const router = express.Router();
router.use(authenticate);
router.post("/", authorizePermission("group-reservations:create"), validate(createGroupReservationSchema), create);
router.get("/", authorizePermission("group-reservations:read"), list);
router.get("/:id", authorizePermission("group-reservations:read"), validateParams(groupParamsSchema), get);
router.get("/:id/billing", authorizePermission("folios:read"), validateParams(groupParamsSchema), billing);
router.post("/:id/master-folio", authorizePermission("group-reservations:update"), validateParams(groupParamsSchema), createMaster);
router.post("/:id/members", authorizePermission("group-reservations:update"), validateParams(groupParamsSchema), validate(addGroupMemberSchema), addMember);
router.delete("/:id/members/:reservationId", authorizePermission("group-reservations:update"), validateParams(groupMemberParamsSchema), removeMember);
router.post("/:id/cancel", authorizePermission("group-reservations:cancel"), validateParams(groupParamsSchema), cancel);
router.get("/:id/transfers", authorizePermission("folios:read"), validateParams(groupParamsSchema), transfers);
router.post("/:id/transfers", authorizePermission("group-reservations:transfer-charges"), validateParams(groupParamsSchema), transfer);
router.post("/:id/invoice", authorizePermission("group-reservations:invoice"), validateParams(groupParamsSchema), invoice);
router.patch("/reservations/:reservationId/billing-mode", authorizePermission("group-reservations:update"), validateParams(reservationBillingParamsSchema), validate(updateReservationBillingModeSchema), updateBillingMode);

export default router;

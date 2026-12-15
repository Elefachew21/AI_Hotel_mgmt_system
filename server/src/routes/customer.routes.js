import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { createCustomerSchema, updateCustomerSchema } from "../utils/validation/customer.validation.js";
import { getOne,list,update,create } from "../controllers/customer.controller.js";

const router = express.Router();
router.post("/", authenticate, authorizePermission("customers:create"), validate(createCustomerSchema), create);
router.get("/", authenticate, authorizePermission("customers:read"), list);
router.get("/:id", authenticate, authorizePermission("customers:read"), getOne);
router.patch("/:id", authenticate, authorizePermission("customers:update"), validate(updateCustomerSchema), update);

export default router;

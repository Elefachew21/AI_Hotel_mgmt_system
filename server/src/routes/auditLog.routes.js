import express from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorizePermission } from '../middleware/authorize.js';
import { list } from '../controllers/auditLog.controller.js';

const router = express.Router();
router.get('/', authenticate, authorizePermission('audit:read'), list);
export default router;

import express from 'express';
import { getPurchaseHistory } from '../controllers/purchaseHistoryController.js';
import { protect, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect);

router.get('/', requirePermission(PERMISSIONS.ORDERS_READ), getPurchaseHistory);

export default router;

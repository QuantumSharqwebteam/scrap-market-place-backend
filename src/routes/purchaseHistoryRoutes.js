import express from 'express';
import { getPurchaseHistory } from '../controllers/purchaseHistoryController.js';
import { protect, requirePermission, requireModule } from '../middleware/authMiddleware.js';
import { MODULES } from '../config/modules.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect, requireModule(MODULES.PURCHASE_HISTORY));

router.get('/', requirePermission(PERMISSIONS.ORDERS_READ), getPurchaseHistory);

export default router;

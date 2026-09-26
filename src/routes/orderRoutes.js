import express from 'express';
import {
  getOrders,
  getOrderStats,
  createOrder,
  getOrderById,
  updateOrderStatus,
  uploadOrderDocument,
  exportOrdersCSV,
} from '../controllers/orderController.js';
import { protect, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

// All order routes require authentication
router.use(protect);

router.route('/')
  .get(requirePermission(PERMISSIONS.ORDERS_READ), getOrders)
  .post(requirePermission(PERMISSIONS.ORDERS_CREATE), createOrder);

router.get('/stats', requirePermission(PERMISSIONS.ORDERS_READ), getOrderStats);
router.get('/export', requirePermission(PERMISSIONS.ORDERS_EXPORT), exportOrdersCSV);

router.route('/:id')
  .get(requirePermission(PERMISSIONS.ORDERS_READ), getOrderById);

router.patch('/:id/status', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), updateOrderStatus);
router.post('/:id/upload-doc', requirePermission(PERMISSIONS.ORDERS_UPLOAD_DOC), uploadOrderDocument);

export default router;



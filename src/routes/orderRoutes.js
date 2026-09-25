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
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// All order routes require authenticated Operator
router.use(protect);
router.use(authorize('operator'));

router.route('/')
  .get(getOrders)
  .post(createOrder);

router.get('/stats', getOrderStats);
router.get('/export', exportOrdersCSV);

router.route('/:id')
  .get(getOrderById);

router.patch('/:id/status', updateOrderStatus);
router.post('/:id/upload-doc', uploadOrderDocument);

export default router;


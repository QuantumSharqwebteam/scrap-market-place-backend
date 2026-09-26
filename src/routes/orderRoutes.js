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

// All order routes require authentication
router.use(protect);

router.route('/')
  .get(authorize('operator', 'vendor'), getOrders)
  .post(authorize('operator'), createOrder);

router.get('/stats', authorize('operator', 'vendor'), getOrderStats);
router.get('/export', authorize('operator', 'vendor'), exportOrdersCSV);

router.route('/:id')
  .get(authorize('operator', 'vendor'), getOrderById);

router.patch('/:id/status', authorize('operator', 'vendor'), updateOrderStatus);
router.post('/:id/upload-doc', authorize('operator', 'vendor'), uploadOrderDocument);

export default router;


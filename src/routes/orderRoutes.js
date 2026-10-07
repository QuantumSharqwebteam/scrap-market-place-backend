import express from 'express';
import {
  getOrders,
  getOrderStats,
  createOrder,
  getOrderById,
  createManifestShareLink,
  getSharedManifest,
  updateOrderStatus,
  uploadOrderDocument,
  exportOrdersCSV,
  verifyPurity,
  schedulePickup,
  updateLocation,
  markDelivered,
} from '../controllers/orderController.js';
import { protect, requirePermission, requireModule } from '../middleware/authMiddleware.js';
import { MODULES } from '../config/modules.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

// Public read-only manifest, opened with a signed share token (must stay above the auth gate)
router.get('/shared/:token', getSharedManifest);

// All other order routes require authentication
router.use(protect, requireModule(MODULES.ORDER_TRACKING));

router.route('/')
  .get(requirePermission(PERMISSIONS.ORDERS_READ), getOrders)
  .post(requirePermission(PERMISSIONS.ORDERS_CREATE), createOrder);

router.get('/stats', requirePermission(PERMISSIONS.ORDERS_READ), getOrderStats);
router.get('/export', requirePermission(PERMISSIONS.ORDERS_EXPORT), exportOrdersCSV);

router.route('/:id')
  .get(requirePermission(PERMISSIONS.ORDERS_READ), getOrderById);

router.post('/:id/share-link', requirePermission(PERMISSIONS.ORDERS_READ), createManifestShareLink);
router.patch('/:id/status', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), updateOrderStatus);
router.post('/:id/upload-doc', requirePermission(PERMISSIONS.ORDERS_UPLOAD_DOC), uploadOrderDocument);

// Logistics Snapshot 5-Step Timeline Actions
router.post('/:id/verify-purity', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), verifyPurity);
router.post('/:id/schedule-pickup', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), schedulePickup);
router.post('/:id/update-location', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), updateLocation);
router.post('/:id/mark-delivered', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), markDelivered);

export default router;




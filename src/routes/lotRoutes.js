import express from 'express';
import {
  getLots,
  getLotById,
  getRelatedLots,
  placeLotOffer,
  startLotMessageThread,
  getMyLots,
  createLot,
  updateLotStatus,
  deleteLot,
} from '../controllers/lotController.js';
import { protect, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect);

// Vendor-specific lot endpoints
router.get('/my-lots', requirePermission(PERMISSIONS.LOTS_CREATE), getMyLots);
router.post('/', requirePermission(PERMISSIONS.LOTS_CREATE), createLot);
router.patch('/:id/status', requirePermission(PERMISSIONS.LOTS_UPDATE), updateLotStatus);
router.delete('/:id', requirePermission(PERMISSIONS.LOTS_DELETE), deleteLot);

// Marketplace lot endpoints (Operator/Vendor read access)
router.get('/', requirePermission(PERMISSIONS.LOTS_READ), getLots);
router.get('/:id', requirePermission(PERMISSIONS.LOTS_READ), getLotById);
router.get('/:id/related', requirePermission(PERMISSIONS.LOTS_READ), getRelatedLots);
router.post('/:id/offers', requirePermission(PERMISSIONS.LOTS_PLACE_OFFER), placeLotOffer);
router.post('/:id/messages', requirePermission(PERMISSIONS.MESSAGES_SEND), startLotMessageThread);

export default router;



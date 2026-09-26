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
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

// Vendor-specific lot endpoints
router.get('/my-lots', authorize('vendor'), getMyLots);
router.post('/', authorize('vendor'), createLot);
router.patch('/:id/status', authorize('vendor'), updateLotStatus);
router.delete('/:id', authorize('vendor'), deleteLot);

// Marketplace lot endpoints (Operator/Vendor read access)
router.get('/', getLots);
router.get('/:id', getLotById);
router.get('/:id/related', getRelatedLots);
router.post('/:id/offers', authorize('operator'), placeLotOffer);
router.post('/:id/messages', authorize('operator'), startLotMessageThread);

export default router;


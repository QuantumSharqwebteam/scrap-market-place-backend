import express from 'express';
import {
  getLots,
  getLotById,
  getRelatedLots,
  placeLotOffer,
  startLotMessageThread,
} from '../controllers/lotController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/', getLots);
router.get('/:id', getLotById);
router.get('/:id/related', getRelatedLots);
router.post('/:id/offers', authorize('operator'), placeLotOffer);
router.post('/:id/messages', authorize('operator'), startLotMessageThread);

export default router;

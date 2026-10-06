import express from 'express';
import {
  getBids,
  getActiveDeals,
  counterBid,
  acceptBid,
  declineBid,
} from '../controllers/bidController.js';
import { protect, requirePermission, requireModule } from '../middleware/authMiddleware.js';
import { MODULES } from '../config/modules.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect, requireModule(MODULES.MESSAGES));

router.get('/active-deals', requirePermission(PERMISSIONS.MESSAGES_READ), getActiveDeals);

router.get('/', requirePermission(PERMISSIONS.MESSAGES_READ), getBids);

router.post('/:id/counter', requirePermission(PERMISSIONS.BIDS_CREATE), counterBid);
router.post('/:id/accept', requirePermission(PERMISSIONS.BIDS_ACCEPT), acceptBid);
router.post('/:id/decline', requirePermission(PERMISSIONS.BIDS_DECLINE), declineBid);

export default router;


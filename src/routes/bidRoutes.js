import express from 'express';
import {
  createBid,
  getBids,
  getActiveDeals,
  counterBid,
  acceptBid,
  declineBid,
} from '../controllers/bidController.js';
import { protect, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect);

router.get('/active-deals', requirePermission(PERMISSIONS.MESSAGES_READ), getActiveDeals);

router.route('/')
  .post(requirePermission(PERMISSIONS.BIDS_CREATE), createBid)
  .get(requirePermission(PERMISSIONS.MESSAGES_READ), getBids);

router.post('/:id/counter', requirePermission(PERMISSIONS.BIDS_CREATE), counterBid);
router.post('/:id/accept', requirePermission(PERMISSIONS.BIDS_ACCEPT), acceptBid);
router.post('/:id/decline', requirePermission(PERMISSIONS.BIDS_DECLINE), declineBid);

export default router;


import express from 'express';
import {
  createBid,
  getBids,
  acceptBid,
  declineBid,
} from '../controllers/bidController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .post(createBid)
  .get(getBids);

router.post('/:id/accept', acceptBid);
router.post('/:id/decline', declineBid);

export default router;

import express from 'express';
import { getVendorReviews, submitReview } from '../controllers/reviewController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/vendor/:vendorId', getVendorReviews);
router.post('/vendor/:vendorId', authorize('operator'), submitReview);

export default router;

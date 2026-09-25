import express from 'express';
import { getPresignedUploadUrl } from '../controllers/uploadController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

/**
 * @route   POST /api/uploads/presign
 * @desc    Generate a presigned S3 upload URL for PDF files
 * @access  Private (Requires authentication)
 */
router.post('/presign', protect, getPresignedUploadUrl);

export default router;

import express from 'express';
import {
  createVendor,
  getVendors,
  getVendorById,
  deleteVendor,
  bulkDeleteVendors,
  updateVendor,
} from '../controllers/vendorController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// All vendor routes require authentication and "operator" role
router.use(protect);
router.use(authorize('operator'));

router.route('/')
  .post(createVendor)
  .get(getVendors)
  .delete(bulkDeleteVendors);

router.post('/bulk-delete', bulkDeleteVendors);

router.route('/:id')
  .get(getVendorById)
  .put(updateVendor)
  .patch(updateVendor)
  .delete(deleteVendor);

export default router;

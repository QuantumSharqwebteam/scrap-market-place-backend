import express from 'express';
import {
  createVendor,
  getVendors,
  getVendorById,
  deleteVendor,
  bulkDeleteVendors,
  updateVendor,
  getUserGroupSuggestions,
} from '../controllers/vendorController.js';
import { protect, requirePermission, requireModule } from '../middleware/authMiddleware.js';
import { MODULES } from '../config/modules.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

// All vendor routes require authentication and vendor management permissions
router.use(protect, requireModule(MODULES.VENDORS));

router.get('/user-groups/suggestions', requirePermission(PERMISSIONS.VENDORS_READ), getUserGroupSuggestions);

router.route('/')
  .post(requirePermission(PERMISSIONS.VENDORS_CREATE), createVendor)
  .get(requirePermission(PERMISSIONS.VENDORS_READ), getVendors)
  .delete(requirePermission(PERMISSIONS.VENDORS_DELETE), bulkDeleteVendors);

router.post('/bulk-delete', requirePermission(PERMISSIONS.VENDORS_DELETE), bulkDeleteVendors);

router.route('/:id')
  .get(requirePermission(PERMISSIONS.VENDORS_READ), getVendorById)
  .put(requirePermission(PERMISSIONS.VENDORS_UPDATE), updateVendor)
  .patch(requirePermission(PERMISSIONS.VENDORS_UPDATE), updateVendor)
  .delete(requirePermission(PERMISSIONS.VENDORS_DELETE), deleteVendor);

export default router;


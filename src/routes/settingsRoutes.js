import express from 'express';
import {
  getSettings,
  updateSettings,
  regenerateErpKey,
  setup2FA,
  verify2FA,
  disable2FA,
  changePassword,
  updateSecurityQuestions,
  addWhitelistVendor,
  removeWhitelistVendor,
} from '../controllers/settingsController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// All settings routes are protected and scoped to operators
router.use(protect);

router.get('/', authorize('operator'), getSettings);
router.put('/', authorize('operator'), updateSettings);

// ERP Key regeneration
router.post('/erp-key/regenerate', authorize('operator'), regenerateErpKey);

// 2FA Management
router.post('/2fa/setup', authorize('operator'), setup2FA);
router.post('/2fa/verify', authorize('operator'), verify2FA);
router.post('/2fa/disable', authorize('operator'), disable2FA);

// Account Security Actions
router.put('/password', changePassword);
router.put('/security-questions', updateSecurityQuestions);

// Vendor Whitelist Management
router.post('/whitelist/vendor', authorize('operator'), addWhitelistVendor);
router.delete('/whitelist/vendor/:vendorId', authorize('operator'), removeWhitelistVendor);

export default router;

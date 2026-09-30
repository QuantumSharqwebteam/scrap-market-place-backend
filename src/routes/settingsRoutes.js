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
  addMember,
  updateMemberPermissions,
  revokeMemberAccess,
  restoreMemberAccess,
} from '../controllers/settingsController.js';
import { protect, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

// All settings routes are protected and scoped by permission
router.use(protect);

router.get('/', requirePermission(PERMISSIONS.SETTINGS_READ), getSettings);
router.put('/', requirePermission(PERMISSIONS.SETTINGS_UPDATE), updateSettings);

// ERP Key regeneration
router.post('/erp-key/regenerate', requirePermission(PERMISSIONS.SETTINGS_ERP_MANAGE), regenerateErpKey);

// 2FA Management
router.post('/2fa/setup', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), setup2FA);
router.post('/2fa/verify', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), verify2FA);
router.post('/2fa/disable', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), disable2FA);

// Account Security Actions (authenticated user modifying their own password/security questions)
router.put('/password', changePassword);
router.put('/security-questions', updateSecurityQuestions);

// Vendor Whitelist Management
router.post('/whitelist/vendor', requirePermission(PERMISSIONS.SETTINGS_WHITELIST_MANAGE), addWhitelistVendor);
router.delete('/whitelist/vendor/:vendorId', requirePermission(PERMISSIONS.SETTINGS_WHITELIST_MANAGE), removeWhitelistVendor);

// Organization Team Members
router.post('/members', requirePermission(PERMISSIONS.SETTINGS_UPDATE), addMember);
router.patch('/members/:id/permissions', requirePermission(PERMISSIONS.SETTINGS_UPDATE), updateMemberPermissions);
router.patch('/members/:id/revoke', requirePermission(PERMISSIONS.SETTINGS_UPDATE), revokeMemberAccess);
router.patch('/members/:id/restore', requirePermission(PERMISSIONS.SETTINGS_UPDATE), restoreMemberAccess);

export default router;


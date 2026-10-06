import express from 'express';
import {
  getSettings,
  updateSettings,
  setup2FA,
  verify2FA,
  disable2FA,
  changePassword,
  updateSecurityQuestions,
  addMember,
  updateMemberPermissions,
  revokeMemberAccess,
  restoreMemberAccess,
} from '../controllers/settingsController.js';
import { protect, requirePermission, requireModule } from '../middleware/authMiddleware.js';
import { MODULES } from '../config/modules.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

// All settings routes are protected and scoped by permission
router.use(protect, requireModule(MODULES.SETTINGS));

router.get('/', requirePermission(PERMISSIONS.SETTINGS_READ), getSettings);
router.put('/', requirePermission(PERMISSIONS.SETTINGS_UPDATE), updateSettings);

// 2FA Management
router.post('/2fa/setup', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), setup2FA);
router.post('/2fa/verify', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), verify2FA);
router.post('/2fa/disable', requirePermission(PERMISSIONS.SETTINGS_2FA_MANAGE), disable2FA);

// Account Security Actions (authenticated user modifying their own password/security questions)
router.put('/password', changePassword);
router.put('/security-questions', updateSecurityQuestions);

// Organization Team Members
router.post('/members', requirePermission(PERMISSIONS.SETTINGS_UPDATE), addMember);
router.patch('/members/:id/permissions', requirePermission(PERMISSIONS.SETTINGS_UPDATE), updateMemberPermissions);
router.patch('/members/:id/revoke', requirePermission(PERMISSIONS.SETTINGS_UPDATE), revokeMemberAccess);
router.patch('/members/:id/restore', requirePermission(PERMISSIONS.SETTINGS_UPDATE), restoreMemberAccess);

export default router;


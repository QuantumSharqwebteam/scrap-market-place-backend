import express from 'express';
import {
  register,
  login,
  googleLogin,
  getMe,
  updateProfile,
  uploadAvatar,
  changePassword,
  setup2FA,
  verify2FA,
  disable2FA,
  loginVerify2FA,
  forgotPassword,
  verifyResetOtp,
  resetPassword,
} from '../controllers/authController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { uploadAvatarMiddleware } from '../middleware/uploadMiddleware.js';

const router = express.Router();

// Public auth routes
router.post('/register', register);
router.post('/login', login);
router.post('/google', googleLogin);
router.post('/2fa/login-verify', loginVerify2FA);
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyResetOtp);
router.post('/reset-password', resetPassword);

// Protected user routes
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.post('/profile/avatar', protect, uploadAvatarMiddleware, uploadAvatar);
router.post('/change-password', protect, changePassword);

// Two-Factor Authentication Management routes (Protected)
router.post('/2fa/setup', protect, setup2FA);
router.post('/2fa/verify', protect, verify2FA);
router.post('/2fa/disable', protect, disable2FA);

// Role-protected test routes for verifying role-based access control
router.get('/operator-test', protect, authorize('operator'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Welcome Operator! You have accessed an operator-only route.',
    user: req.user.toSafeObject ? req.user.toSafeObject() : req.user,
  });
});

router.get('/vendor-test', protect, authorize('vendor'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Welcome Vendor! You have accessed a vendor-only route.',
    user: req.user.toSafeObject ? req.user.toSafeObject() : req.user,
  });
});

export default router;

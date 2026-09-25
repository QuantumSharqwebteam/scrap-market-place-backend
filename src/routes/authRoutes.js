import express from 'express';
import {
  register,
  login,
  getMe,
} from '../controllers/authController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public auth routes
router.post('/register', register);
router.post('/login', login);

// Protected user route
router.get('/me', protect, getMe);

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

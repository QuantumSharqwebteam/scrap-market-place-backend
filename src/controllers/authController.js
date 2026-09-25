import jwt from 'jsonwebtoken';
import User from '../models/User.js';

/**
 * Generate signed JWT token
 */
const generateToken = (id, role) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(
    { id, role },
    secret,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
};

/**
 * Enforce server-side password strength rules
 */
const validatePasswordStrength = (password) => {
  if (typeof password !== 'string') return false;
  const hasMinLength = password.length >= 8;
  const hasUpperCase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  return hasMinLength && hasUpperCase && hasNumber && hasSymbol;
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const register = async (req, res, next) => {
  try {
    const { fullName, jobTitle, email, password, confirmPassword, role } = req.body;

    // Validate required fields
    if (
      !fullName?.trim() ||
      !jobTitle?.trim() ||
      !email?.trim() ||
      !password ||
      !confirmPassword ||
      !role?.trim()
    ) {
      return res.status(400).json({
        message: 'All fields are required: fullName, jobTitle, email, password, confirmPassword, role',
      });
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const cleanEmail = email.toLowerCase().trim();
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({
        message: 'Please enter a valid email address',
      });
    }

    // Passwords match validation
    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Passwords do not match',
      });
    }

    // Role validation
    const cleanRole = role.toLowerCase().trim();
    if (!['operator', 'vendor'].includes(cleanRole)) {
      return res.status(400).json({
        message: 'Role must be either "operator" or "vendor"',
      });
    }

    // Password strength validation
    if (!validatePasswordStrength(password)) {
      return res.status(400).json({
        message:
          'Password must be at least 8 characters long and contain at least one uppercase letter, one number, and one symbol',
      });
    }

    // Duplicate email check
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        message: 'An account with this email address already exists',
      });
    }

    // Create user
    const user = await User.create({
      fullName: fullName.trim(),
      jobTitle: jobTitle.trim(),
      email: cleanEmail,
      password,
      role: cleanRole,
    });

    const token = generateToken(user._id, user.role);

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    // Handle MongoDB duplicate key error if reached race condition
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'An account with this email address already exists',
      });
    }
    next(error);
  }
};

/**
 * @desc    Authenticate user & get token
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = async (req, res, next) => {
  try {
    const { email, password, role, portal } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({
        message: 'Please provide both email and password',
      });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Query user and explicitly include password field for comparison
    const user = await User.findOne({ email: cleanEmail }).select('+password');

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    // Check role/portal match if provided by the client
    const requestedPortalOrRole = (role || portal || '').toLowerCase().trim();
    if (requestedPortalOrRole) {
      let expectedRole = requestedPortalOrRole;
      if (requestedPortalOrRole.includes('operator')) {
        expectedRole = 'operator';
      } else if (requestedPortalOrRole.includes('vendor')) {
        expectedRole = 'vendor';
      }

      if (user.role !== expectedRole) {
        return res.status(403).json({
          message: `This account is not registered as ${expectedRole}. Please select the correct portal.`,
        });
      }
    }

    const token = generateToken(user._id, user.role);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get current authenticated user profile
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = async (req, res, next) => {
  try {
    return res.status(200).json({
      success: true,
      user: req.user.toSafeObject ? req.user.toSafeObject() : req.user,
    });
  } catch (error) {
    next(error);
  }
};

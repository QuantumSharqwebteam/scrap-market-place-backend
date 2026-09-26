import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';

/**
 * Middleware to verify JWT token and protect routes.
 * Expects "Authorization: Bearer <token>" in the request headers.
 */
export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      message: 'Not authorized, no token provided',
    });
  }

  try {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      return res.status(500).json({
        message: 'Server configuration error: JWT_SECRET is not configured',
      });
    }
    const decoded = jwt.verify(token, jwtSecret);

    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({
        message: 'Not authorized, user belonging to this token no longer exists',
      });
    }

    req.user = user;

    // If user is a vendor, resolve and attach linked Vendor record
    if ((user.role || '').toLowerCase() === 'vendor') {
      let vendorDoc = null;
      if (user.vendor) {
        vendorDoc = await Vendor.findById(user.vendor);
      }
      if (!vendorDoc) {
        vendorDoc = await Vendor.findOne({
          $or: [{ user: user._id }, { secureEmail: user.email.toLowerCase() }],
        });
        if (vendorDoc && !user.vendor) {
          user.vendor = vendorDoc._id;
          await User.findByIdAndUpdate(user._id, { vendor: vendorDoc._id });
        }
      }
      if (vendorDoc) {
        req.vendor = vendorDoc;
        req.vendorId = vendorDoc._id;
      }
    }

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        message: 'Not authorized, token has expired',
      });
    }
    return res.status(401).json({
      message: 'Not authorized, invalid token',
    });
  }
};

/**
 * Middleware to restrict access to specific roles.
 * Must be used after the `protect` middleware.
 * 
 * @param  {...string} roles - Allowed roles (e.g. 'operator', 'vendor')
 */
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: 'Not authorized, user not authenticated',
      });
    }

    const normalizedAllowedRoles = roles.flat().map((r) => String(r).toLowerCase());
    const userRole = (req.user.role || '').toLowerCase();


    if (!normalizedAllowedRoles.includes(userRole)) {
      return res.status(403).json({
        message: `Forbidden: Access denied. Role '${req.user.role}' is not authorized to access this resource.`,
      });
    }

    next();
  };
};

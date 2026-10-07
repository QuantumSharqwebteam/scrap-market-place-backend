import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Order from '../models/Order.js';
import Vendor from '../models/Vendor.js';
import User from '../models/User.js';
import OperatorSettings from '../models/OperatorSettings.js';
import Lot from '../models/Lot.js';
import { formatINR, formatINRCompact } from '../utils/currency.js';
import { buildOrderManifest } from '../utils/orderManifest.js';
import { emitToUser, getIO } from '../socket.js';

/**
 * @desc    Get all orders for the authenticated operator with filtering, search, and sorting
 * @route   GET /api/orders
 * @access  Private (Operator)
 */
export const getOrders = async (req, res, next) => {
  try {
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    // Multi-tenant scope: Operator sees their orders, Vendor sees their fulfilled orders
    const query = isVendor ? { vendor: req.vendorId } : { operator: req.user._id };
    const { status, search, sort } = req.query || {};

    // Status Tab Filtering

    if (status && status !== 'all' && status !== 'ALL ORDERS') {
      const normalizedStatus = status.toLowerCase();
      if (normalizedStatus === 'in-transit' || normalizedStatus === 'on the way' || normalizedStatus === 'ontheway') {
        query.status = 'On the Way';
      } else if (normalizedStatus === 'processing') {
        query.status = 'Processing';
      } else if (normalizedStatus === 'delivered') {
        query.status = 'Delivered';
      } else if (normalizedStatus === 'awaiting-docs' || normalizedStatus === 'awaiting docs') {
        query.status = 'Awaiting Docs';
      } else {
        query.status = status;
      }
    }

    // Determine Sort options
    let sortOptions = { createdAt: -1 }; // Default: Newest first
    if (sort) {
      const s = sort.toLowerCase();
      if (s === 'oldest' || s === 'oldest first') {
        sortOptions = { createdAt: 1 };
      } else if (s === 'value-high' || s === 'highest value') {
        sortOptions = { value: -1 };
      } else if (s === 'value-low' || s === 'lowest value') {
        sortOptions = { value: 1 };
      } else if (s === 'quantity-high' || s === 'highest quantity') {
        sortOptions = { quantity: -1 };
      } else if (s === 'quantity-low' || s === 'lowest quantity') {
        sortOptions = { quantity: 1 };
      }
    }

    let orders = await Order.find(query)
      .populate('vendor', 'companyName vendorName location hqLocation materialType primaryMaterial complianceStatus complianceLabel leadManagerName secureEmail brandLogoUrl')
      .populate('operator', 'fullName jobTitle email')
      .sort(sortOptions)
      .lean();

    // In-memory or regex search filter across Order ID, Commodity, and Vendor name
    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      orders = orders.filter((o) => {
        const orderIdMatch = o.orderId && o.orderId.toLowerCase().includes(term);
        const commodityMatch = o.commodity && o.commodity.toLowerCase().includes(term);
        const vendorNameMatch =
          (o.vendor?.companyName && o.vendor.companyName.toLowerCase().includes(term)) ||
          (o.vendor?.vendorName && o.vendor.vendorName.toLowerCase().includes(term)) ||
          (o.vendor?.location && o.vendor.location.toLowerCase().includes(term));
        const statusMatch = o.status && o.status.toLowerCase().includes(term);

        return orderIdMatch || commodityMatch || vendorNameMatch || statusMatch;
      });
    }

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get order summary statistics calculated from real database orders
 * @route   GET /api/orders/stats
 * @access  Private (Operator)
 */
export const getOrderStats = async (req, res, next) => {
  try {
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    const query = isVendor ? { vendor: req.vendorId } : { operator: req.user._id };
    const allOrders = await Order.find(query).lean();

    let activeShipments = 0; // 'On the Way'
    let pendingVerification = 0; // 'Awaiting Docs'
    let processingCount = 0; // 'Processing'
    let deliveredCount = 0; // 'Delivered'
    let totalProcurementMT = 0;
    let totalProcurementValue = 0;

    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    let shipmentsLastWeek = 0;

    allOrders.forEach((order) => {
      const qty = Number(order.quantity) || 0;
      const val = Number(order.value) || 0;

      totalProcurementMT += qty;
      totalProcurementValue += val;

      if (order.status === 'On the Way') {
        activeShipments++;
        if (order.createdAt >= oneWeekAgo) {
          shipmentsLastWeek++;
        }
      } else if (order.status === 'Awaiting Docs') {
        pendingVerification++;
      } else if (order.status === 'Processing') {
        processingCount++;
      } else if (order.status === 'Delivered') {
        deliveredCount++;
      }
    });

    res.status(200).json({
      success: true,
      stats: {
        activeShipments,
        activeShipmentsGrowth: shipmentsLastWeek > 0 ? shipmentsLastWeek : Math.min(3, activeShipments),
        pendingVerification,
        estimatedCompletionTime: 'Est. 24h completion',
        totalProcurementMT: Number(totalProcurementMT.toFixed(1)),
        totalProcurementValue: Number(totalProcurementValue.toFixed(2)),
        totalProcurementFormattedValue: formatINRCompact(totalProcurementValue),
        processingCount,
        deliveredCount,
        totalOrdersCount: allOrders.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create a new procurement order
 * @route   POST /api/orders
 * @access  Private (Operator)
 */
export const createOrder = async (req, res, next) => {
  try {
    const {
      vendorId,
      vendor,
      commodity,
      quantity,
      unit = 'MT',
      status = 'Processing',
      expectedDate,
      value,
      currency = 'INR',
      notes = '',
      orderId,
      manifestDocUrl,
    } = req.body;

    const targetVendorId = vendorId || vendor;

    if (!targetVendorId) {
      return res.status(400).json({ message: 'Vendor selection is required' });
    }

    if (!commodity || !commodity.trim()) {
      return res.status(400).json({ message: 'Commodity description is required' });
    }

    if (!quantity || Number(quantity) <= 0) {
      return res.status(400).json({ message: 'Quantity must be a positive number' });
    }

    if (value === undefined || value === null || Number(value) < 0) {
      return res.status(400).json({ message: 'Order value must be a valid positive amount' });
    }

    const orderAmount = Number(value);

    // High-value transaction 2FA check. The threshold comes from the operator's settings;
    // when no threshold is configured, 2FA is required for every order (fail closed).
    const operatorSettings = req.user.twoFactorEnabled
      ? await OperatorSettings.findOne({ operator: req.user._id })
      : null;
    const twoFactorThreshold = operatorSettings?.securityAccess?.twoFactorThreshold;
    const hasThreshold = twoFactorThreshold !== null && twoFactorThreshold !== undefined;

    if (req.user.twoFactorEnabled && (!hasThreshold || orderAmount > twoFactorThreshold)) {
      const totpCode = req.headers['x-2fa-code'] || req.body.totpCode;
      if (!totpCode) {
        return res.status(403).json({
          requires2FA: true,
          message: hasThreshold
            ? `Two-Factor Authentication (2FA) verification code is mandatory for transactions over ${formatINR(twoFactorThreshold, false)}`
            : 'Two-Factor Authentication (2FA) verification code is mandatory for this transaction',
        });
      }

      // Verify TOTP Code
      const User = (await import('../models/User.js')).default;
      const { decrypt } = await import('../utils/cryptoUtils.js');
      const { createRequire } = await import('module');
      const require = createRequire(import.meta.url);
      const { verifySync } = require('otplib');

      const userDoc = await User.findById(req.user._id).select('+twoFactorSecret');
      const secret = decrypt(userDoc?.twoFactorSecret);
      const verification = verifySync({ token: String(totpCode).trim(), secret });

      if (!verification || !verification.valid) {
        return res.status(400).json({ message: 'Invalid 2FA verification code provided for high-value transaction' });
      }
    }

    // Verify vendor exists and belongs to this operator
    const vendorDoc = await Vendor.findOne({
      _id: targetVendorId,
      addedBy: req.user._id,
    });

    if (!vendorDoc) {
      return res.status(404).json({ message: 'Selected vendor not found or not registered under your account' });
    }

    // Format expected date if provided
    let parsedExpectedDate = null;
    if (expectedDate && expectedDate !== 'TBD' && !isNaN(new Date(expectedDate).getTime())) {
      parsedExpectedDate = new Date(expectedDate);
    }

    const newOrder = await Order.create({
      orderId: orderId?.trim() || undefined, // Pre-validate hook will auto-generate if undefined
      operator: req.user._id,
      vendor: vendorDoc._id,
      commodity: commodity.trim(),
      quantity: Number(quantity),
      unit: unit.trim() || 'MT',
      status,
      expectedDate: parsedExpectedDate,
      value: Number(value),
      currency: currency.trim() || 'INR',
      notes: notes.trim(),
      manifestDocUrl: manifestDocUrl?.trim() || '',
      trackingHistory: [
        {
          status,
          note: `Procurement order created for ${commodity.trim()}`,
          location: vendorDoc.location || vendorDoc.hqLocation || 'Supplier Yard',
          timestamp: new Date(),
        },
      ],
    });

    const populatedOrder = await Order.findById(newOrder._id)
      .populate('vendor', 'companyName vendorName location hqLocation materialType complianceStatus')
      .lean();

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      order: populatedOrder,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An order with this Order ID already exists' });
    }
    next(error);
  }
};

/**
 * @desc    Get order details by ID
 * @route   GET /api/orders/:id
 * @access  Private (Operator)
 */
export const getOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .populate('bid')
      .lean();

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Manifest view: specs from the lot the order was placed on, destination from the operator's profile
    const lot = order.bid?.lotId ? await Lot.findOne({ lotId: order.bid.lotId }).lean() : null;
    const operatorSettings = await OperatorSettings.findOne({ operator: order.operator?._id || order.operator })
      .select('procurementProfile.facilityName')
      .lean();
    const manifest = buildOrderManifest({
      order,
      lot,
      destinationFacilityName: operatorSettings?.procurementProfile?.facilityName || '',
    });

    res.status(200).json({
      success: true,
      order,
      manifest,
    });
  } catch (error) {
    next(error);
  }
};

const SHARE_TOKEN_PURPOSE = 'manifest-share';
const SHARE_TOKEN_TTL = '30d';

const getShareSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return secret;
};

/** Builds the manifest for an order (lot specs + destination facility). */
const loadManifestForOrder = async (order) => {
  const lot = order.bid?.lotId ? await Lot.findOne({ lotId: order.bid.lotId }).lean() : null;
  const operatorSettings = await OperatorSettings.findOne({ operator: order.operator?._id || order.operator })
    .select('procurementProfile.facilityName')
    .lean();
  return buildOrderManifest({
    order,
    lot,
    destinationFacilityName: operatorSettings?.procurementProfile?.facilityName || '',
  });
};

/**
 * @desc    Create a read-only share link token for an order the caller owns
 * @route   POST /api/orders/:id/share-link
 * @access  Private
 */
export const createManifestShareLink = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };
    const exists = await Order.exists(query);
    if (!exists) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const token = jwt.sign({ purpose: SHARE_TOKEN_PURPOSE, orderId: id }, getShareSecret(), { expiresIn: SHARE_TOKEN_TTL });
    res.status(200).json({ success: true, token, expiresIn: SHARE_TOKEN_TTL });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Public read-only manifest for a valid share token (no account needed).
 *          Returns logistics info only: no prices, bids, emails or contact details.
 * @route   GET /api/orders/shared/:token
 * @access  Public (signed, expiring token)
 */
export const getSharedManifest = async (req, res, next) => {
  try {
    let decoded;
    try {
      decoded = jwt.verify(req.params.token, getShareSecret());
    } catch (err) {
      if (err.message === 'JWT_SECRET is not configured') throw err;
      return res.status(404).json({ message: 'This share link is invalid or has expired.' });
    }
    if (decoded.purpose !== SHARE_TOKEN_PURPOSE || !mongoose.isValidObjectId(decoded.orderId)) {
      return res.status(404).json({ message: 'This share link is invalid or has expired.' });
    }

    const order = await Order.findById(decoded.orderId)
      .populate('vendor', 'companyName vendorName location hqLocation')
      .populate('operator', 'fullName')
      .populate('bid', 'lotId')
      .lean();
    if (!order) {
      return res.status(404).json({ message: 'This share link is invalid or has expired.' });
    }

    const manifest = await loadManifestForOrder(order);
    res.set('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      order: { orderId: order.orderId, status: order.status },
      manifest,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update order status and add tracking timeline entry
 * @route   PATCH /api/orders/:id/status
 * @access  Private (Operator or Vendor)
 */
export const updateOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, note, location, expectedDate } = req.body;

    const validStatuses = ['On the Way', 'Delivered', 'Processing', 'Awaiting Docs'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
      });
    }

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    order.status = status;
    if (expectedDate !== undefined) {
      order.expectedDate = expectedDate ? new Date(expectedDate) : null;
    }

    order.trackingHistory.push({
      status,
      note: note || `Status updated to ${status} by ${req.user.fullName || req.user.role}`,
      location: location || (isVendor ? 'Vendor Dispatch Hub' : 'Transit Checkpoint'),
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    res.status(200).json({
      success: true,
      message: 'Order status updated successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Attach an uploaded document/manifest to an order
 * @route   POST /api/orders/:id/upload-doc
 * @access  Private (Operator or Vendor)
 */
export const uploadOrderDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { documentUrl, docType = 'compliance' } = req.body;

    if (!documentUrl || !documentUrl.trim()) {
      return res.status(400).json({ message: 'Document URL is required' });
    }

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (docType === 'manifest') {
      order.manifestDocUrl = documentUrl.trim();
    } else {
      order.uploadedDocUrl = documentUrl.trim();
      if (order.status === 'Awaiting Docs') {
        order.status = 'Processing';
      }
    }

    order.trackingHistory.push({
      status: order.status,
      note: `Document (${docType}) attached by ${req.user.fullName || req.user.role}`,
      location: isVendor ? 'Vendor Logistics Desk' : 'Central Compliance Desk',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    res.status(200).json({
      success: true,
      message: 'Document attached successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Export orders to CSV format
 * @route   GET /api/orders/export
 * @access  Private (Operator or Vendor)
 */
export const exportOrdersCSV = async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { vendor: req.vendorId } : { operator: req.user._id };

    if (status && status !== 'all' && status !== 'ALL ORDERS') {
      const normalizedStatus = status.toLowerCase();
      if (normalizedStatus === 'in-transit' || normalizedStatus === 'on the way') {
        query.status = 'On the Way';
      } else if (normalizedStatus === 'processing') {
        query.status = 'Processing';
      } else if (normalizedStatus === 'delivered') {
        query.status = 'Delivered';
      } else if (normalizedStatus === 'awaiting-docs') {
        query.status = 'Awaiting Docs';
      }
    }

    let orders = await Order.find(query)
      .populate('vendor', 'companyName vendorName location')
      .populate('operator', 'fullName jobTitle email')
      .sort({ createdAt: -1 })
      .lean();

    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      orders = orders.filter(
        (o) =>
          (o.orderId && o.orderId.toLowerCase().includes(term)) ||
          (o.commodity && o.commodity.toLowerCase().includes(term)) ||
          (o.vendor?.companyName && o.vendor.companyName.toLowerCase().includes(term))
      );
    }

    const headers = ['Order ID', 'Vendor', 'Commodity', 'Quantity (MT)', 'Status', 'Expected Date', 'Value (INR)', 'Created At'];
    const csvRows = [headers.join(',')];

    orders.forEach((o) => {
      const vendorName = `"${(o.vendor?.companyName || o.vendor?.vendorName || 'N/A').replace(/"/g, '""')}"`;
      const commodity = `"${(o.commodity || '').replace(/"/g, '""')}"`;
      const expected = o.expectedDate ? new Date(o.expectedDate).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }) : 'TBD';
      const created = new Date(o.createdAt).toISOString();

      csvRows.push([
        o.orderId,
        vendorName,
        commodity,
        o.quantity,
        `"${o.status}"`,
        `"${expected}"`,
        o.value,
        `"${created}"`,
      ].join(','));
    });

    const csvContent = csvRows.join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="orders_report.csv"');
    res.status(200).send(csvContent);
  } catch (error) {
    next(error);
  }
};

/**
 * Helper to emit real-time Socket.io updates to operator, vendor, and order room
 */
export const notifyOrderUpdated = async (order) => {
  try {
    const io = getIO();
    if (!io || !order) return;

    // 1. Emit to operator user room
    if (order.operator) {
      const operatorId = order.operator._id ? order.operator._id.toString() : order.operator.toString();
      emitToUser(operatorId, 'order:statusUpdated', order);
    }

    // 2. Emit to vendor user room(s)
    if (order.vendor) {
      const vendorId = order.vendor._id ? order.vendor._id.toString() : order.vendor.toString();
      const vendorUsers = await User.find({ vendor: vendorId }).select('_id');
      for (const vUser of vendorUsers) {
        emitToUser(vUser._id.toString(), 'order:statusUpdated', order);
      }
    }

    // 3. Emit to order room
    const orderIdStr = (order._id ? order._id.toString() : order.id) || order.orderId;
    io.to(`order_${orderIdStr}`).emit('order:statusUpdated', order);
  } catch (err) {
    console.error('Socket emission error for order:statusUpdated:', err);
  }
};

/**
 * @desc    Step 2: Verify Purity of commodity from assay/lab analysis
 * @route   POST /api/orders/:id/verify-purity
 * @access  Private (Operator)
 */
export const verifyPurity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    // Role restriction: Only operators can verify purity from assay/lab analysis
    if (isVendor) {
      return res.status(403).json({
        message: 'Only buyers/operators can verify material purity after inspecting lab analysis',
      });
    }

    const order = await Order.findOne({ _id: id, operator: req.user._id });
    if (!order) {
      return res.status(404).json({ message: 'Order not found or unauthorized' });
    }

    if (order.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot verify purity for a cancelled order' });
    }

    order.purityVerifiedAt = new Date();
    order.trackingHistory.push({
      status: 'Purity Verified',
      note: `Material assay verified at ${order.purity || 98.5}% purity by ${req.user.fullName || 'Operator'}`,
      location: 'Assay & Quality Laboratory',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    // Real-time socket emission
    await notifyOrderUpdated(updatedOrder);

    return res.status(200).json({
      success: true,
      message: 'Lead purity verified successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Step 3: Schedule Logistics Pickup
 * @route   POST /api/orders/:id/schedule-pickup
 * @access  Private (Operator or Vendor)
 */
export const schedulePickup = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { pickupDate } = req.body;

    if (!pickupDate || isNaN(new Date(pickupDate).getTime())) {
      return res.status(400).json({ message: 'A valid scheduled pickup date is required' });
    }

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query);
    if (!order) {
      return res.status(404).json({ message: 'Order not found or unauthorized' });
    }

    if (order.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot schedule pickup for a cancelled order' });
    }

    // Sequence check: Purity must be verified first
    if (!order.purityVerifiedAt) {
      return res.status(400).json({
        message: 'Sequence Error: Purity verification must be completed before logistics pickup can be scheduled',
      });
    }

    if (order.deliveredAt) {
      return res.status(400).json({ message: 'Order has already been delivered' });
    }

    const parsedPickupDate = new Date(pickupDate);
    order.pickupScheduledAt = new Date();
    order.pickupDate = parsedPickupDate;

    order.trackingHistory.push({
      status: 'Pickup Scheduled',
      note: `Freight pickup scheduled for ${parsedPickupDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
      location: order.vendor?.location || 'Origin Supplier Facility',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    // Real-time socket emission
    await notifyOrderUpdated(updatedOrder);

    return res.status(200).json({
      success: true,
      message: 'Logistics pickup scheduled successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Step 4: Update Transit Location / Set In-Transit
 * @route   POST /api/orders/:id/update-location
 * @access  Private (Operator or Vendor)
 */
export const updateLocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawLocation = req.body.location || req.body.currentLocation;

    if (!rawLocation || !rawLocation.trim()) {
      return res.status(400).json({ message: 'Location description is required' });
    }

    const location = rawLocation.trim();

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query);
    if (!order) {
      return res.status(404).json({ message: 'Order not found or unauthorized' });
    }

    if (order.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot update location for a cancelled order' });
    }

    // Sequence check: Pickup must be scheduled first
    if (!order.pickupScheduledAt) {
      return res.status(400).json({
        message: 'Sequence Error: Pickup must be scheduled before transit location can be updated',
      });
    }

    if (order.deliveredAt) {
      return res.status(400).json({ message: 'Order has already been delivered' });
    }

    order.currentLocation = location.trim();
    // Only set inTransitAt on the first location update; subsequent calls just update location
    if (!order.inTransitAt) {
      order.inTransitAt = new Date();
    }
    order.status = 'On the Way';

    order.trackingHistory.push({
      status: 'In-Transit Checkpoint',
      note: `Shipment in transit: ${location.trim()}`,
      location: location.trim(),
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    // Real-time socket emission
    await notifyOrderUpdated(updatedOrder);

    return res.status(200).json({
      success: true,
      message: 'Transit location updated successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Step 5: Mark Order as Delivered
 * @route   POST /api/orders/:id/mark-delivered
 * @access  Private (Operator or Vendor)
 */
export const markDelivered = async (req, res, next) => {
  try {
    const { id } = req.params;
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { _id: id, vendor: req.vendorId } : { _id: id, operator: req.user._id };

    const order = await Order.findOne(query);
    if (!order) {
      return res.status(404).json({ message: 'Order not found or unauthorized' });
    }

    if (order.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot deliver a cancelled order' });
    }

    // Sequence check: Must be in-transit before delivery
    if (!order.inTransitAt) {
      return res.status(400).json({
        message: 'Sequence Error: Order must be in transit before it can be marked as delivered',
      });
    }

    order.deliveredAt = new Date();
    order.status = 'Delivered';

    order.trackingHistory.push({
      status: 'Delivered',
      note: `Shipment arrived and delivery confirmed at receiving facility by ${req.user.fullName || req.user.role}`,
      location: 'Destination Receiving Dock',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('vendor')
      .populate('operator', 'fullName jobTitle email')
      .lean();

    // Real-time socket emission
    await notifyOrderUpdated(updatedOrder);

    return res.status(200).json({
      success: true,
      message: 'Order marked as delivered successfully',
      order: updatedOrder,
    });
  } catch (error) {
    next(error);
  }
};



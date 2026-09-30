import Order from '../models/Order.js';
import Vendor from '../models/Vendor.js';
import User from '../models/User.js';
import OperatorSettings from '../models/OperatorSettings.js';
import { emitToUser, getIO } from '../socket.js';

/**
 * Auto-seed initial reference orders if the operator has no orders yet
 */
const seedInitialOrdersForOperator = async (operatorId) => {
  try {
    // Find or create default reference vendors for this operator
    let apex = await Vendor.findOne({ addedBy: operatorId, companyName: /Apex Recovery/i });
    if (!apex) {
      apex = await Vendor.create({
        companyName: 'Apex Recovery Co.',
        vendorName: 'Apex Recovery Co.',
        licenseNumber: 'LIC-MI-2026-8812',
        hqLocation: 'Detroit, MI',
        location: 'Detroit, MI',
        materialType: 'Lead-Acid Batteries',
        primaryMaterial: 'Lead-Acid Batteries',
        monthlyCapacity: 500,
        complianceStatus: 'compliant',
        complianceLabel: 'ISO 14001',
        leadManagerName: 'David Miller',
        secureEmail: 'david@apexrecovery.com',
        addedBy: operatorId,
      });
    }

    let metalsDirect = await Vendor.findOne({ addedBy: operatorId, companyName: /Metals Direct/i });
    if (!metalsDirect) {
      metalsDirect = await Vendor.create({
        companyName: 'Metals Direct Inc.',
        vendorName: 'Metals Direct Inc.',
        licenseNumber: 'LIC-IL-2026-9421',
        hqLocation: 'Chicago, IL',
        location: 'Chicago, IL',
        materialType: 'Lead Bullion (99%)',
        primaryMaterial: 'Lead Bullion (99%)',
        monthlyCapacity: 800,
        complianceStatus: 'compliant',
        complianceLabel: 'R2v3 Certified',
        leadManagerName: 'Sarah Jenkins',
        secureEmail: 'sarah@metalsdirect.com',
        addedBy: operatorId,
      });
    }

    let cleanCycle = await Vendor.findOne({ addedBy: operatorId, companyName: /CleanCycle/i });
    if (!cleanCycle) {
      cleanCycle = await Vendor.create({
        companyName: 'CleanCycle Group',
        vendorName: 'CleanCycle Group',
        licenseNumber: 'LIC-TX-2026-3392',
        hqLocation: 'Houston, TX',
        location: 'Houston, TX',
        materialType: 'Refined Lead Ingots',
        primaryMaterial: 'Refined Lead Ingots',
        monthlyCapacity: 350,
        complianceStatus: 'pending',
        complianceLabel: 'ISO 9001',
        leadManagerName: 'Carlos Rodriguez',
        secureEmail: 'carlos@cleancycle.com',
        addedBy: operatorId,
      });
    }

    let horizon = await Vendor.findOne({ addedBy: operatorId, companyName: /Horizon/i });
    if (!horizon) {
      horizon = await Vendor.create({
        companyName: 'Horizon Recycling',
        vendorName: 'Horizon Recycling',
        licenseNumber: 'LIC-AZ-2026-7714',
        hqLocation: 'Phoenix, AZ',
        location: 'Phoenix, AZ',
        materialType: 'Lead Dross',
        primaryMaterial: 'Lead Dross',
        monthlyCapacity: 200,
        complianceStatus: 'compliant',
        complianceLabel: 'ISO 14001',
        leadManagerName: 'Emily Clark',
        secureEmail: 'emily@horizonrecycling.com',
        addedBy: operatorId,
      });
    }

    const initialOrders = [
      // 4 Primary Visible Orders from Reference Design:
      {
        orderId: '#ORD-4402',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Lead-Acid Batteries',
        quantity: 22.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-24'),
        value: 42240,
      },
      {
        orderId: '#ORD-4398',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Lead Bullion (99%)',
        quantity: 45.5,
        unit: 'MT',
        status: 'Delivered',
        expectedDate: new Date('2024-10-20'),
        value: 105105,
      },
      {
        orderId: '#ORD-4410',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Refined Lead Ingots',
        quantity: 15.2,
        unit: 'MT',
        status: 'Processing',
        expectedDate: new Date('2024-11-02'),
        value: 35112,
      },
      {
        orderId: '#ORD-4415',
        operator: operatorId,
        vendor: horizon._id,
        commodity: 'Lead Dross',
        quantity: 30.0,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 57000,
      },
      // 11 Additional Active Shipments (Total 12 On the Way):
      {
        orderId: '#ORD-4403',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Industrial VRLA Batteries',
        quantity: 18.5,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-26'),
        value: 37000,
      },
      {
        orderId: '#ORD-4404',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Soft Lead Scrap',
        quantity: 25.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-27'),
        value: 55000,
      },
      {
        orderId: '#ORD-4405',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Mixed Battery Plates',
        quantity: 20.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-28'),
        value: 41000,
      },
      {
        orderId: '#ORD-4406',
        operator: operatorId,
        vendor: horizon._id,
        commodity: 'Lead Flakes & Paste',
        quantity: 16.5,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-29'),
        value: 33000,
      },
      {
        orderId: '#ORD-4407',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Flooded Cell Batteries',
        quantity: 24.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-30'),
        value: 48000,
      },
      {
        orderId: '#ORD-4408',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Remelted Lead Blocks',
        quantity: 32.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-10-31'),
        value: 73600,
      },
      {
        orderId: '#ORD-4409',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Pure Lead Wire Scrap',
        quantity: 14.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-11-01'),
        value: 32200,
      },
      {
        orderId: '#ORD-4411',
        operator: operatorId,
        vendor: horizon._id,
        commodity: 'Battery Terminals & Connectors',
        quantity: 11.5,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-11-03'),
        value: 26450,
      },
      {
        orderId: '#ORD-4412',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Automotive Starter Batteries',
        quantity: 28.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-11-04'),
        value: 58800,
      },
      {
        orderId: '#ORD-4413',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Lead Pipe & Sheathing',
        quantity: 21.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-11-05'),
        value: 48300,
      },
      {
        orderId: '#ORD-4414',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Industrial UPS Batteries',
        quantity: 19.0,
        unit: 'MT',
        status: 'On the Way',
        expectedDate: new Date('2024-11-06'),
        value: 43700,
      },
      // 7 Additional Awaiting Docs Orders (Total 8 Awaiting Docs):
      {
        orderId: '#ORD-4416',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Lead Wheel Weights',
        quantity: 12.0,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 25200,
      },
      {
        orderId: '#ORD-4417',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Refined Lead Bars',
        quantity: 17.5,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 40250,
      },
      {
        orderId: '#ORD-4418',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Lead Cable Strippings',
        quantity: 15.0,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 34500,
      },
      {
        orderId: '#ORD-4419',
        operator: operatorId,
        vendor: horizon._id,
        commodity: 'Substation Battery Banks',
        quantity: 26.0,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 54600,
      },
      {
        orderId: '#ORD-4420',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Telecom Backup Batteries',
        quantity: 23.5,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 49350,
      },
      {
        orderId: '#ORD-4421',
        operator: operatorId,
        vendor: metalsDirect._id,
        commodity: 'Lead Smelting Residue',
        quantity: 18.0,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 36000,
      },
      {
        orderId: '#ORD-4422',
        operator: operatorId,
        vendor: cleanCycle._id,
        commodity: 'Mixed Scrap Lead Solids',
        quantity: 14.6,
        unit: 'MT',
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 30660,
      },
      // Additional Delivered order (Total 442.8 MT):
      {
        orderId: '#ORD-4395',
        operator: operatorId,
        vendor: apex._id,
        commodity: 'Lead-Acid Battery Scrap',
        quantity: 20.0,
        unit: 'MT',
        status: 'Delivered',
        expectedDate: new Date('2024-10-15'),
        value: 42000,
      },
    ];

    for (const ord of initialOrders) {
      await Order.create(ord);
    }
  } catch (err) {
    console.error('Error auto-seeding initial orders:', err);
  }
};

/**
 * @desc    Get all orders for the authenticated operator with filtering, search, and sorting
 * @route   GET /api/orders
 * @access  Private (Operator)
 */
export const getOrders = async (req, res, next) => {
  try {
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    // Auto-seed initial orders for new operators in dev mode
    if (!isVendor && process.env.NODE_ENV !== 'test') {
      const existingCount = await Order.countDocuments({ operator: req.user._id });
      if (existingCount === 0) {
        await seedInitialOrdersForOperator(req.user._id);
      }
    }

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

    // Auto-seed for new operators in dev mode
    if (!isVendor && process.env.NODE_ENV !== 'test') {
      const existingCount = await Order.countDocuments({ operator: req.user._id });
      if (existingCount === 0) {
        await seedInitialOrdersForOperator(req.user._id);
      }
    }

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
        totalProcurementFormattedValue: `$${(totalProcurementValue >= 1000000 ? (totalProcurementValue / 1000000).toFixed(1) + 'M' : totalProcurementValue.toLocaleString('en-US'))} USD`,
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
      currency = 'USD',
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
            ? `Two-Factor Authentication (2FA) verification code is mandatory for transactions over $${twoFactorThreshold.toLocaleString('en-US')}`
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
      currency: currency.trim() || 'USD',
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

    res.status(200).json({
      success: true,
      order,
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

    const headers = ['Order ID', 'Vendor', 'Commodity', 'Quantity (MT)', 'Status', 'Expected Date', 'Value (USD)', 'Created At'];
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



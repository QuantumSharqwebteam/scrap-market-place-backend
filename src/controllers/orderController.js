import Order from '../models/Order.js';
import Vendor from '../models/Vendor.js';

/**
 * @desc    Get all orders for the authenticated operator with filtering, search, and sorting
 * @route   GET /api/orders
 * @access  Private (Operator)
 */
export const getOrders = async (req, res, next) => {
  try {
    const { status, search, sort } = req.query;

    // Multi-tenant scope to current Operator
    const query = { operator: req.user._id };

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
      .populate('vendor', 'companyName vendorName location hqLocation materialType primaryMaterial complianceStatus complianceLabel leadManagerName secureEmail')
      .sort(sortOptions)
      .lean();

    // Search filter across Order ID, Commodity, and Vendor name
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
    const operatorId = req.user._id;

    const allOrders = await Order.find({ operator: operatorId }).lean();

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
      orderId: orderId?.trim() || undefined,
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

    const order = await Order.findOne({
      _id: id,
      operator: req.user._id,
    })
      .populate('vendor')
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
 * @access  Private (Operator)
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

    const order = await Order.findOne({
      _id: id,
      operator: req.user._id,
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    order.status = status;
    if (expectedDate !== undefined) {
      order.expectedDate = expectedDate ? new Date(expectedDate) : null;
    }

    order.trackingHistory.push({
      status,
      note: note || `Status updated to ${status}`,
      location: location || 'Transit Checkpoint',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id).populate('vendor').lean();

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
 * @desc    Attach an uploaded document/manifest to an order (e.g. from Awaiting Docs)
 * @route   POST /api/orders/:id/upload-doc
 * @access  Private (Operator)
 */
export const uploadOrderDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { documentUrl, docType = 'compliance' } = req.body;

    if (!documentUrl || !documentUrl.trim()) {
      return res.status(400).json({ message: 'Document URL is required' });
    }

    const order = await Order.findOne({
      _id: id,
      operator: req.user._id,
    });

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
      note: `Document (${docType}) uploaded and verified`,
      location: 'Central Compliance Desk',
      timestamp: new Date(),
    });

    await order.save();

    const updatedOrder = await Order.findById(order._id).populate('vendor').lean();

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
 * @access  Private (Operator)
 */
export const exportOrdersCSV = async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const query = { operator: req.user._id };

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

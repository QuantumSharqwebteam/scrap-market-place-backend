import Order from '../models/Order.js';
import {
  buildPurchaseHistoryFilter,
  mapPurchaseHistoryOrder,
  parsePaging,
  METRICS_GROUP_STAGE,
} from '../utils/purchaseHistory.js';

/**
 * @desc    Purchase history of the logged-in operator: summary metrics plus a page of orders
 * @route   GET /api/purchase-history?page&limit&status&vendorId&startDate&endDate
 * @access  Private (Operator)
 */
export const getPurchaseHistory = async (req, res, next) => {
  try {
    if ((req.user.role || '').toLowerCase() === 'vendor') {
      return res.status(403).json({ success: false, message: 'Purchase history is available to buyer accounts only' });
    }

    const { page, limit } = parsePaging(req.query);
    const { filter, error } = buildPurchaseHistoryFilter({
      operatorId: req.user._id,
      status: req.query.status,
      vendorId: req.query.vendorId,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });
    if (error) return res.status(400).json({ success: false, message: error });

    const [orders, [totals]] = await Promise.all([
      Order.find(filter)
        .populate('vendor', 'companyName vendorName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.aggregate([{ $match: filter }, METRICS_GROUP_STAGE]),
    ]);

    const totalOrders = totals?.totalOrders || 0;

    return res.status(200).json({
      success: true,
      metrics: {
        totalOrders,
        totalSpend: totals?.totalSpend || 0,
        materialsProcuredMT: totals?.materialsProcuredMT || 0,
      },
      orders: orders.map(mapPurchaseHistoryOrder),
      pagination: {
        totalOrders,
        totalPages: Math.max(1, Math.ceil(totalOrders / limit)),
        currentPage: page,
        pageSize: limit,
      },
    });
  } catch (error) {
    next(error);
  }
};

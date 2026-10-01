import mongoose from 'mongoose';

// Filter key -> order statuses it covers
const STATUS_GROUPS = {
  completed: { statuses: ['Completed', 'Delivered'], label: 'COMPLETED' },
  on_the_way: { statuses: ['On the Way', 'In-Transit'], label: 'ON THE WAY' },
  dispatched: { statuses: ['Dispatched'], label: 'DISPATCHED' },
  cancelled: { statuses: ['Cancelled'], label: 'CANCELLED' },
  processing: { statuses: ['Processing'], label: 'PROCESSING' },
  awaiting_docs: { statuses: ['Awaiting Docs'], label: 'AWAITING DOCS' },
};

export const PURCHASE_HISTORY_STATUS_KEYS = Object.keys(STATUS_GROUPS);

const normaliseStatusKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Display label for an order status (e.g. "Delivered" -> "COMPLETED") */
export const getStatusLabel = (status) => {
  const group = Object.values(STATUS_GROUPS).find((g) => g.statuses.includes(status));
  return group ? group.label : String(status || '').toUpperCase();
};

/** Page / page size from the query string, clamped to sensible values */
export const parsePaging = ({ page, limit } = {}) => {
  const pageSize = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);
  const currentPage = Math.max(parseInt(page, 10) || 1, 1);
  return { page: currentPage, limit: pageSize };
};

/**
 * MongoDB filter for an operator's purchase history.
 * Returns { error } when a filter value is invalid.
 */
export const buildPurchaseHistoryFilter = ({ operatorId, status, vendorId, startDate, endDate }) => {
  const filter = { operator: new mongoose.Types.ObjectId(String(operatorId)) };

  const statusKey = normaliseStatusKey(status);
  if (statusKey && statusKey !== 'all') {
    const group = STATUS_GROUPS[statusKey];
    if (!group) return { error: `Unknown status "${status}"` };
    filter.status = { $in: group.statuses };
  }

  if (vendorId) {
    if (!mongoose.Types.ObjectId.isValid(vendorId)) return { error: 'Invalid vendor' };
    filter.vendor = new mongoose.Types.ObjectId(String(vendorId));
  }

  const range = {};
  if (startDate) {
    const start = new Date(`${String(startDate).slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) return { error: 'Invalid start date' };
    range.$gte = start;
  }
  if (endDate) {
    const end = new Date(`${String(endDate).slice(0, 10)}T23:59:59.999Z`);
    if (Number.isNaN(end.getTime())) return { error: 'Invalid end date' };
    range.$lte = end;
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) return { error: 'Start date must be before the end date' };
  if (range.$gte || range.$lte) filter.createdAt = range;

  return { filter };
};

/** Shape one order for the purchase history table */
export const mapPurchaseHistoryOrder = (order) => ({
  _id: order._id,
  orderId: order.orderId,
  date: order.createdAt ? new Date(order.createdAt).toISOString().slice(0, 10) : null,
  materialType: order.commodity,
  quantityMT: order.quantity,
  unit: order.unit || 'MT',
  purity: order.purity ?? null,
  vendorName: order.vendor?.companyName || order.vendor?.vendorName || '',
  valueINR: order.value,
  currency: order.currency || 'INR',
  status: getStatusLabel(order.status),
  documentUrl: order.manifestDocUrl || order.uploadedDocUrl || '',
});

/** $group stage: totals for the filtered orders; cancelled orders count as orders but not as spend / volume */
export const METRICS_GROUP_STAGE = {
  $group: {
    _id: null,
    totalOrders: { $sum: 1 },
    totalSpend: { $sum: { $cond: [{ $ne: ['$status', 'Cancelled'] }, '$value', 0] } },
    materialsProcuredMT: { $sum: { $cond: [{ $ne: ['$status', 'Cancelled'] }, '$quantity', 0] } },
  },
};

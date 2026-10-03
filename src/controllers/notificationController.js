import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import Bid from '../models/Bid.js';
import Order from '../models/Order.js';
import User from '../models/User.js';

const MAX_ITEMS = 20;
const MAX_READ_KEYS = 300;
const RECENT_ORDER_DAYS = 14;

const isVendorUser = (user) => (user.role || '').toLowerCase() === 'vendor';

/**
 * Notifications are built from live records (there is no separate notification table):
 *  - the latest message of each conversation, when the other party wrote it
 *  - open deals that are waiting on this user's turn
 *  - orders that changed in the last two weeks
 * Each one has a stable key; the keys the user has marked as read are stored on the user.
 */
export const buildNotifications = async (user, vendorId, readKeys = []) => {
  const read = new Set(readKeys);
  const userId = String(user._id);
  const vendor = isVendorUser(user);
  const scope = vendor ? { vendor: vendorId } : { operator: user._id };
  if (vendor && !vendorId) return [];

  const since = new Date(Date.now() - RECENT_ORDER_DAYS * 24 * 60 * 60 * 1000);
  const turn = vendor ? 'vendor' : 'operator';

  const [conversations, bids, orders] = await Promise.all([
    Conversation.find({ ...scope, lastMessage: { $ne: null } })
      .sort({ lastMessageAt: -1 })
      .limit(10)
      .populate('lastMessage', 'sender senderName senderRole type content createdAt')
      .populate('vendor', 'companyName vendorName')
      .populate('operator', 'fullName')
      .lean(),
    Bid.find({ ...scope, status: { $in: ['open', 'pending', 'countered'] } })
      .sort({ updatedAt: -1 })
      .limit(10)
      .lean(),
    Order.find({ ...scope, updatedAt: { $gte: since } })
      .sort({ updatedAt: -1 })
      .limit(10)
      .select('orderId status commodity quantity updatedAt')
      .lean(),
  ]);

  const items = [];

  for (const c of conversations) {
    const m = c.lastMessage;
    if (!m || String(m.sender) === userId) continue; // your own message is not a notification
    const other = vendor ? c.operator?.fullName : c.vendor?.companyName || c.vendor?.vendorName;
    const key = `msg:${m._id}`;
    items.push({
      key,
      type: 'message',
      title: `New message from ${m.senderName || other || 'your counterparty'}`,
      body: String(m.content || '').slice(0, 120),
      createdAt: m.createdAt,
      link: `${vendor ? '/vendor/messages' : '/messages'}?conversationId=${c._id}`,
      read: read.has(key),
    });
  }

  for (const b of bids) {
    const currentTurn = b.currentTurn || (b.status === 'countered' ? 'operator' : 'vendor');
    if (currentTurn !== turn) continue;
    const key = `deal:${b._id}:${new Date(b.updatedAt).getTime()}`;
    const countered = b.status === 'countered';
    items.push({
      key,
      type: 'deal',
      title: countered ? 'Counter offer received' : 'Order request awaiting your response',
      body: `${b.batchTitle || b.material}${b.unitPricePerKg ? ` — ₹${Number(b.unitPricePerKg * 1000).toLocaleString('en-IN')}/MT` : ''}`,
      createdAt: b.updatedAt,
      link: vendor ? `/vendor/orders/${b._id}` : '/messages',
      read: read.has(key),
    });
  }

  for (const o of orders) {
    const key = `order:${o._id}:${o.status}`;
    items.push({
      key,
      type: ['On the Way', 'Dispatched', 'In-Transit'].includes(o.status) ? 'logistics' : 'order',
      title: `Order ${o.orderId} is ${o.status}`,
      body: `${o.quantity} MT ${o.commodity || ''}`.trim(),
      createdAt: o.updatedAt,
      link: vendor ? `/vendor/orders/${o._id}` : `/orders/${o._id}/manifest`,
      read: read.has(key),
    });
  }

  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, MAX_ITEMS);
};

/**
 * @desc    Recent notifications for the logged-in user
 * @route   GET /api/notifications
 * @access  Private
 */
export const getNotifications = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+readNotificationKeys');
    const notifications = await buildNotifications(req.user, req.vendorId, user?.readNotificationKeys || []);
    return res.status(200).json({
      success: true,
      unreadCount: notifications.filter((n) => !n.read).length,
      notifications,
    });
  } catch (error) {
    next(error);
  }
};

const rememberRead = async (userId, keys) => {
  const user = await User.findById(userId).select('+readNotificationKeys');
  const merged = [...new Set([...(user.readNotificationKeys || []), ...keys])].slice(-MAX_READ_KEYS);
  user.readNotificationKeys = merged;
  await user.save({ validateBeforeSave: false });
};

/**
 * @desc    Mark one notification (by key) as read
 * @route   PATCH /api/notifications/read   body: { key }
 * @access  Private
 */
export const markNotificationRead = async (req, res, next) => {
  try {
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    if (!key || key.length > 120) {
      return res.status(400).json({ success: false, message: 'A notification key is required' });
    }
    await rememberRead(req.user._id, [key]);
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Mark every current notification as read
 * @route   PATCH /api/notifications/read-all
 * @access  Private
 */
export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const current = await buildNotifications(req.user, req.vendorId, []);
    await rememberRead(req.user._id, current.map((n) => n.key));
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
};

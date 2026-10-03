import mongoose from 'mongoose';
import Conversation from './src/models/Conversation.js';
import Bid from './src/models/Bid.js';
import Order from './src/models/Order.js';
import User from './src/models/User.js';
import { getNotifications, markNotificationRead, markAllNotificationsRead } from './src/controllers/notificationController.js';

process.env.NODE_ENV = 'test';

let passed = 0;
let failed = 0;
const assert = (condition, name) => {
  if (condition) {
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${name}`);
    failed++;
  }
};

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(data) {
    this.body = data;
    return this;
  },
});
const chain = (value) => {
  const q = { sort: () => q, limit: () => q, populate: () => q, select: () => q, lean: () => q, then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};
const oid = () => new mongoose.Types.ObjectId();
const call = async (handler, req) => {
  const res = createMockRes();
  await handler(req, res, (err) => err && console.error(err));
  return res;
};

console.log('\n🧪 Notifications Test Suite\n');

const operatorId = oid();
const vendorId = oid();
const now = Date.now();
const messageFromVendor = { _id: oid(), sender: oid(), senderName: 'Apex Recovery', content: 'Can you do 150?', createdAt: new Date(now - 5 * 60000) };
const ownMessage = { _id: oid(), sender: operatorId, senderName: 'jimmy', content: 'My own note', createdAt: new Date(now - 60000) };
const seen = {};
const fixed = { c1: oid(), c2: oid(), b1: oid(), b2: oid(), o1: oid() };

// Captures the filters used, so scoping can be checked
Conversation.find = (query) => {
  seen.conversation = query;
  return chain([
    { _id: fixed.c1, operator: { fullName: 'jimmy' }, vendor: { companyName: 'Apex Recovery' }, lastMessage: messageFromVendor },
    { _id: fixed.c2, operator: { fullName: 'jimmy' }, vendor: { companyName: 'Other' }, lastMessage: ownMessage },
  ]);
};
Bid.find = (query) => {
  seen.bid = query;
  return chain([
    { _id: fixed.b1, status: 'countered', currentTurn: 'operator', batchTitle: '45 MT Gel Packs', unitPricePerKg: 178, updatedAt: new Date(now - 10 * 60000) },
    { _id: fixed.b2, status: 'pending', currentTurn: 'vendor', batchTitle: 'Waiting on seller', unitPricePerKg: 150, updatedAt: new Date(now - 20 * 60000) },
  ]);
};
Order.find = (query) => {
  seen.order = query;
  return chain([{ _id: fixed.o1, orderId: '#ORD-1001', status: 'On the Way', commodity: 'Lead', quantity: 12, updatedAt: new Date(now - 3600000) }]);
};
let stored = [];
User.findById = () => ({
  select: () => ({
    then: (res, rej) => Promise.resolve({ readNotificationKeys: stored, save: async function () { stored = this.readNotificationKeys; } }).then(res, rej),
  }),
});

const operatorReq = { user: { _id: operatorId, role: 'operator' } };

// Operator view
let res = await call(getNotifications, operatorReq);
const items = res.body.notifications;
assert(res.statusCode === 200 && items.length === 3, 'Operator gets message, deal and order notifications');
assert(String(seen.conversation.operator) === String(operatorId) && String(seen.bid.operator) === String(operatorId) && String(seen.order.operator) === String(operatorId), "Every query is scoped to the logged-in operator's own records");
assert(!items.some((i) => i.body === 'My own note'), 'Your own messages are not notifications');
assert(items.some((i) => i.type === 'deal' && i.title === 'Counter offer received') && !items.some((i) => i.body.includes('Waiting on seller')), "Only deals waiting on the operator's turn appear");
assert(items.some((i) => i.type === 'logistics' && i.link.includes('/manifest')), 'Order updates link to the manifest');
assert(items.every((i, idx) => idx === 0 || new Date(items[idx - 1].createdAt) >= new Date(i.createdAt)), 'Newest first');
assert(res.body.unreadCount === 3, 'Everything is unread at first');

// Mark one, then all
const first = items[0].key;
res = await call(markNotificationRead, { ...operatorReq, body: { key: first } });
assert(res.statusCode === 200 && stored.includes(first), 'Marking one notification stores its key');
res = await call(getNotifications, operatorReq);
assert(res.body.unreadCount === 2 && res.body.notifications.find((n) => n.key === first).read === true, 'The unread count drops by one');
assert((await call(markNotificationRead, { ...operatorReq, body: {} })).statusCode === 400, 'A missing key is refused (400)');
res = await call(markAllNotificationsRead, operatorReq);
res = await call(getNotifications, operatorReq);
assert(res.body.unreadCount === 0 && res.body.notifications.every((n) => n.read), 'Mark all as read clears the badge');

// Vendor view uses the vendor record and its own links
stored = [];
res = await call(getNotifications, { user: { _id: oid(), role: 'vendor' }, vendorId });
assert(String(seen.conversation.vendor) === String(vendorId) && String(seen.bid.vendor) === String(vendorId), "Vendor queries are scoped to the vendor's own record");
assert(res.body.notifications.every((n) => !n.link.startsWith('/messages') && !n.link.includes('/manifest')), 'Vendor links stay inside the vendor portal');
assert(res.body.notifications.some((n) => n.type === 'deal' && n.link.startsWith('/vendor/orders/')), 'Vendor deal notifications open the order detail page');
res = await call(getNotifications, { user: { _id: oid(), role: 'vendor' } });
assert(res.statusCode === 200 && res.body.notifications.length === 0, 'A vendor without a linked record gets an empty list');

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

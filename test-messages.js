import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import {
  getConversations,
  getConversationById,
  getOrCreateConversation,
} from './src/controllers/conversationController.js';
import {
  getMessages,
  sendMessage,
} from './src/controllers/messageController.js';
import {
  getBids,
  acceptBid,
  counterBid,
  declineBid,
} from './src/controllers/bidController.js';
import Conversation from './src/models/Conversation.js';
import Message from './src/models/Message.js';
import Vendor from './src/models/Vendor.js';
import Bid from './src/models/Bid.js';
import Lot from './src/models/Lot.js';
import Order from './src/models/Order.js';
import User from './src/models/User.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_marketplace_2026';
process.env.JWT_EXPIRES_IN = '1h';

let passedCount = 0;
let failedCount = 0;

const assert = (condition, message) => {
  if (condition) {
    console.log(`✅ [PASS] ${message}`);
    passedCount++;
  } else {
    console.error(`❌ [FAIL] ${message}`);
    failedCount++;
  }
};

const createMockRes = () => {
  const res = {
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
  };
  return res;
};

// In-memory Mock DB Stores
const mockUsers = [];
const mockVendors = [];
const mockConversations = [];
const mockMessages = [];
const mockBids = [];

const createQuery = (execFn) => {
  const promise = Promise.resolve().then(execFn);
  promise.populate = (path, select) => createQuery(async () => {
    const res = await execFn();
    if (!res) return res;
    if (Array.isArray(res)) {
      return res.map((item) => populateItem(item, path));
    }
    return populateItem(res, path);
  });
  promise.select = () => promise;
  promise.sort = () => promise;
  return promise;
};

const populateItem = (item, path) => {
  const copy = { ...item };
  if (path === 'vendor' || path?.path === 'vendor') {
    copy.vendor = mockVendors.find((v) => v._id.toString() === (copy.vendor?._id || copy.vendor)?.toString()) || copy.vendor;
  }
  if (path === 'lastMessage' || path?.path === 'lastMessage') {
    let msg = mockMessages.find((m) => m._id.toString() === (copy.lastMessage?._id || copy.lastMessage)?.toString());
    if (msg && msg.bid) {
      msg = { ...msg, bid: mockBids.find((b) => b._id.toString() === (msg.bid?._id || msg.bid)?.toString()) || msg.bid };
    }
    copy.lastMessage = msg || copy.lastMessage;
  }
  if (path === 'bid') {
    copy.bid = mockBids.find((b) => b._id.toString() === (copy.bid?._id || copy.bid)?.toString()) || copy.bid;
  }
  return copy;
};

// Setup Model Mocks
Vendor.findById = (id) => createQuery(() => mockVendors.find((v) => v._id.toString() === id.toString()) || null);
User.findById = (id) => createQuery(() => mockUsers.find((u) => u._id.toString() === id.toString()) || null);

Conversation.find = (filter) => createQuery(() => {
  return mockConversations.filter((c) => {
    if (filter.operator && c.operator.toString() !== filter.operator.toString()) return false;
    return true;
  });
});

Conversation.findById = (id) => createQuery(() => mockConversations.find((c) => c._id.toString() === id.toString()) || null);
Conversation.findOne = (filter) => createQuery(() => {
  return mockConversations.find((c) => {
    if (filter.operator && c.operator.toString() !== filter.operator.toString()) return false;
    if (filter.vendor && c.vendor.toString() !== filter.vendor.toString()) return false;
    return true;
  }) || null;
});

Conversation.create = async (data) => {
  const newConv = {
    _id: `conv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
    save: async function () { return this; },
  };
  mockConversations.push(newConv);
  return newConv;
};

Message.find = (filter) => createQuery(() => {
  return mockMessages.filter((m) => {
    if (filter.conversation && m.conversation.toString() !== filter.conversation.toString()) return false;
    return true;
  });
});

Message.findById = (id) => createQuery(() => mockMessages.find((m) => m._id.toString() === id.toString()) || null);

Message.create = async (data) => {
  const newMsg = {
    _id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  mockMessages.push(newMsg);
  return newMsg;
};

Bid.find = (filter) => createQuery(() => {
  return mockBids.filter((b) => {
    if (filter.operator && b.operator.toString() !== filter.operator.toString()) return false;
    return true;
  });
});

Bid.findById = (id) => createQuery(() => {
  const b = mockBids.find((item) => item._id.toString() === id.toString());
  if (b && !b.save) {
    b.save = async function() { return this; };
  }
  return b || null;
});

// Orders created when an order request is accepted
const mockOrders = [];
Order.findOne = (q = {}) => ({
  select: async () => null,
  then: (fn) => Promise.resolve(
    mockOrders.find((o) => (q.bid && String(o.bid) === String(q.bid)) || (q.orderId && o.orderId === q.orderId)) || null
  ).then(fn),
});
Order.create = async (doc) => {
  const o = { _id: `order_${mockOrders.length + 1}`, ...doc, createdAt: new Date() };
  mockOrders.push(o);
  return o;
};

// No lots are needed for these threads
Lot.findOne = async () => null;
Lot.findById = async () => null;

Bid.create = async (data) => {
  const newBid = {
    _id: `bid_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
    save: async function () { return this; },
  };
  mockBids.push(newBid);
  return newBid;
};

const runMessagingTests = async () => {
  // The mocks above skip schema validation, so check the real schemas accept every message type in use
  {
    const messageErrors = ['text', 'bid_received', 'counter_offer', 'order_received', 'system'].map((type) =>
      new Message({
        conversation: new mongoose.Types.ObjectId(),
        sender: new mongoose.Types.ObjectId(),
        senderRole: 'operator',
        senderName: 'Test',
        type,
        content: 'x',
      }).validateSync()
    );
    const badType = new Message({
      conversation: new mongoose.Types.ObjectId(), sender: new mongoose.Types.ObjectId(),
      senderRole: 'operator', senderName: 'Test', type: 'nonsense', content: 'x',
    }).validateSync();
    const convoError = new Conversation({
      operator: new mongoose.Types.ObjectId(), vendor: new mongoose.Types.ObjectId(), lastMessageType: 'counter_offer',
    }).validateSync();
    assert(
      messageErrors.every((e) => !e) && Boolean(badType) && !convoError,
      'Schema: Message and conversation accept counter_offer (and other negotiation types) but still reject unknown types'
    );
  }

  console.log('\n====================================================');
  console.log('🧪 Starting Real-Time Messaging Test Suite');
  console.log('====================================================\n');

  const operator1 = {
    _id: '67bcb0010000000000000001',
    role: 'operator',
    fullName: 'Marcus Chen',
    email: 'marcus@leadtrack.com',
  };

  const operator2 = {
    _id: '67bcb0010000000000000002',
    role: 'operator',
    fullName: 'Sarah Connor',
    email: 'sarah@cyberdyne.com',
  };

  const vendor1 = {
    _id: '67bcb0010000000000000010',
    companyName: 'Apex Battery Recyclers',
    vendorName: 'Apex Battery Recyclers',
    addedBy: operator1._id,
    materialType: 'Mixed VRLA Batteries',
    primaryMaterial: 'Mixed VRLA Batteries',
    location: 'Detroit, MI',
    status: 'active',
    complianceLabel: 'ISO 14001',
    leadManagerName: 'Arthur Dent',
    secureEmail: 'arthur@apexbattery.com',
  };

  mockUsers.push(operator1, operator2);
  mockVendors.push(vendor1);

  // ----------------------------------------------------
  // Test 1: Get or Create Conversation for Vendor
  // ----------------------------------------------------
  const createConvReq = {
    user: operator1,
    params: { vendorId: vendor1._id },
  };
  const createConvRes = createMockRes();
  await getOrCreateConversation(createConvReq, createConvRes, (err) => {});
  assert(
    createConvRes.statusCode === 200 &&
      createConvRes.body?.data?.vendor?.companyName === 'Apex Battery Recyclers',
    'Conversation: Get or create conversation successfully initializes thread with vendor'
  );

  const conversationId = createConvRes.body.data._id;

  // ----------------------------------------------------
  // Test 2: Send regular text message
  // ----------------------------------------------------
  const sendMsgReq = {
    user: operator1,
    params: { id: conversationId },
    body: {
      content: 'Hello Arthur, what is your latest lead scrap rate?',
      type: 'text',
    },
  };
  const sendMsgRes = createMockRes();
  await sendMessage(sendMsgReq, sendMsgRes, (err) => {});
  assert(
    sendMsgRes.statusCode === 201 &&
      sendMsgRes.body?.data?.content === 'Hello Arthur, what is your latest lead scrap rate?' &&
      sendMsgRes.body?.data?.type === 'text',
    'Messages: Operator can send text messages to vendor thread'
  );

  // ----------------------------------------------------
  // Test 3: Retrieve conversation message history
  // ----------------------------------------------------
  const getHistoryReq = {
    user: operator1,
    params: { id: conversationId },
  };
  const getHistoryRes = createMockRes();
  await getMessages(getHistoryReq, getHistoryRes, (err) => {});
  assert(
    getHistoryRes.statusCode === 200 &&
      getHistoryRes.body?.data?.length === 1 &&
      getHistoryRes.body?.data?.every((m) => m.type === 'text'),
    'History: Fetches chronological history of plain text messages'
  );

  // ----------------------------------------------------
  // Test 4: Scoping authorization - Operator 2 cannot access Operator 1 conversation
  // ----------------------------------------------------
  const forbiddenReq = {
    user: operator2,
    params: { id: conversationId },
  };
  const forbiddenRes = createMockRes();
  await getMessages(forbiddenReq, forbiddenRes, (err) => {});
  assert(
    forbiddenRes.statusCode === 403,
    'Scoping Security: Operator 2 blocked with 403 when trying to read Operator 1 conversation'
  );

  // ----------------------------------------------------
  // Buyer can revise their own pending order with a counter offer
  // ----------------------------------------------------
  const pendingOrder = await Bid.create({
    operator: operator1._id,
    vendor: vendor1._id,
    lotId: 'LOT #9921-X',
    material: 'Mixed VRLA Batteries',
    quantityMT: 40,
    unitPricePerKg: 1.92,
    amount: 76800,
    status: 'pending',
    currentTurn: 'vendor',
    lastActionBy: 'operator',
    history: [],
  });
  const reviseRes = createMockRes();
  await counterBid({ user: operator1, params: { id: pendingOrder._id }, body: { unitPricePerKg: 2.05, quantityMT: 40, notes: 'Higher purity' } }, reviseRes, () => {});
  assert(
    reviseRes.statusCode === 200 && pendingOrder.unitPricePerKg === 2.05 && pendingOrder.amount === 82000 &&
      pendingOrder.status === 'countered' && pendingOrder.currentTurn === 'vendor',
    'Counter Offer: Buyer can revise their own pending order; total recalculated and the seller keeps the turn'
  );
  const sellerCounter = await Bid.create({
    operator: operator1._id, vendor: vendor1._id, lotId: 'LOT #1', material: 'Lead', quantityMT: 10,
    unitPricePerKg: 2, amount: 20000, status: 'countered', currentTurn: 'vendor', lastActionBy: 'vendor', history: [],
  });
  const blockedRes = createMockRes();
  await counterBid({ user: operator1, params: { id: sellerCounter._id }, body: { unitPricePerKg: 1.5, quantityMT: 10 } }, blockedRes, () => {});
  assert(blockedRes.statusCode === 400, 'Counter Offer: Buyer cannot counter while the seller is the one who last acted and holds the turn');

  // ----------------------------------------------------
  // Test 5: Accept an existing order request updates status and logs confirmation message
  // ----------------------------------------------------
  const existingBid = await Bid.create({
    operator: operator1._id,
    vendor: vendor1._id,
    lotId: 'LOT #9921-X',
    material: 'Mixed VRLA Batteries',
    quantityMT: 45,
    unitPricePerKg: 1.92,
    amount: 86400,
    status: 'pending',
  });
  const bidId = existingBid._id;
  const acceptReq = {
    user: operator1,
    params: { id: bidId },
  };
  const acceptRes = createMockRes();
  await acceptBid(acceptReq, acceptRes, (err) => {});
  assert(
    acceptRes.statusCode === 200 && acceptRes.body?.data?.status === 'accepted',
    'Order Action: Accepting an order request updates status to "accepted"'
  );
  const tx = acceptRes.body?.transaction;
  assert(
    mockOrders.length === 1 && mockOrders[0].status === 'Processing' && mockOrders[0].finalizedAt instanceof Date &&
      String(mockOrders[0].bid) === String(bidId) && mockOrders[0].value === 86400,
    'Accept: Creates one confirmed order (Processing) linked to the request, with the finalized time'
  );
  assert(
    tx && /^#TX-\d+-\d+$/.test(tx.transactionId) && /^ORD-\d+$/.test(tx.orderId) && tx.status === 'Finalized' &&
      tx.itemDetail === 'Mixed VRLA Batteries (Batch #LOT #9921-X)' && tx.quantity === '45,000 kg' &&
      tx.agreedRate === '₹1.92 / kg' && tx.totalContractValue === '₹86,400.00' && String(tx.orderRecordId) === String(mockOrders[0]._id),
    'Accept: Returns the transaction summary (ID, item, quantity, agreed rate, total contract value)'
  );
  assert(
    mockMessages.some((m) => m.type === 'system' && m.content === `Offer accepted! Order ${mockOrders[0].orderId} has been finalized and moved to fulfillment.`),
    'Accept: Posts the "Offer accepted!" system message into the conversation thread'
  );
  const againRes = createMockRes();
  await acceptBid({ user: operator1, params: { id: bidId } }, againRes, () => {});
  assert(againRes.statusCode === 400 && mockOrders.length === 1, 'Accept: Accepting twice is rejected and does not create a second order');

  const waitingOnSeller = await Bid.create({
    operator: operator1._id, vendor: vendor1._id, lotId: 'LOT #5', material: 'Lead', quantityMT: 5,
    unitPricePerKg: 2, amount: 10000, status: 'pending', currentTurn: 'vendor', lastActionBy: 'operator',
  });
  const ownRes = createMockRes();
  await acceptBid({ user: operator1, params: { id: waitingOnSeller._id } }, ownRes, () => {});
  assert(ownRes.statusCode === 400 && mockOrders.length === 1, 'Accept: A buyer cannot accept their own proposal while it waits on the seller');

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('====================================================\n');
  process.exit(failedCount > 0 ? 1 : 0);
};

runMessagingTests();

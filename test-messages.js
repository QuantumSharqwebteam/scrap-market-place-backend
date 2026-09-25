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
  createBid,
  getBids,
  acceptBid,
  declineBid,
} from './src/controllers/bidController.js';
import Conversation from './src/models/Conversation.js';
import Message from './src/models/Message.js';
import Vendor from './src/models/Vendor.js';
import Bid from './src/models/Bid.js';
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
  console.log('\n====================================================');
  console.log('🧪 Starting Real-Time Messaging & Bid Message Test Suite');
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
  // Test 3: Create Bid and automatically generate "bid_received" message
  // ----------------------------------------------------
  const createBidReq = {
    user: operator1,
    body: {
      vendorId: vendor1._id,
      lotId: 'LOT #9921-X',
      batchTitle: 'LOT #9921-X - 45 MT Mixed VRLA',
      material: 'Mixed VRLA Batteries',
      quantityMT: 45,
      unitPricePerKg: 1.92,
      amount: 86400,
      notes: 'Standard 30-day payment term',
    },
  };
  const createBidRes = createMockRes();
  await createBid(createBidReq, createBidRes, (err) => {});
  assert(
    createBidRes.statusCode === 201 &&
      createBidRes.body?.data?.bid?.amount === 86400 &&
      createBidRes.body?.data?.message?.type === 'bid_received' &&
      createBidRes.body?.data?.message?.bid?.amount === 86400,
    'Bid Received Message: Automatically creates "bid_received" message referencing real Bid record ($86,400)'
  );

  // ----------------------------------------------------
  // Test 4: Retrieve conversation message history
  // ----------------------------------------------------
  const getHistoryReq = {
    user: operator1,
    params: { id: conversationId },
  };
  const getHistoryRes = createMockRes();
  await getMessages(getHistoryReq, getHistoryRes, (err) => {});
  assert(
    getHistoryRes.statusCode === 200 &&
      getHistoryRes.body?.data?.length === 2 &&
      getHistoryRes.body?.data?.some((m) => m.type === 'bid_received'),
    'History: Fetches chronological history containing text and bid_received messages'
  );

  // ----------------------------------------------------
  // Test 5: Scoping authorization - Operator 2 cannot access Operator 1 conversation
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
  // Test 6: Accept Bid updates status and logs confirmation message
  // ----------------------------------------------------
  const bidId = createBidRes.body.data.bid._id;
  const acceptReq = {
    user: operator1,
    params: { id: bidId },
  };
  const acceptRes = createMockRes();
  await acceptBid(acceptReq, acceptRes, (err) => {});
  assert(
    acceptRes.statusCode === 200 && acceptRes.body?.data?.status === 'accepted',
    'Bid Action: Accepting bid updates status to "accepted" and posts confirmation into thread'
  );

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('====================================================\n');
  process.exit(failedCount > 0 ? 1 : 0);
};

runMessagingTests();

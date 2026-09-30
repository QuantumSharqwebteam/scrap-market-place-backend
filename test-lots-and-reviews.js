import jwt from 'jsonwebtoken';
import {
  getLots,
  getLotById,
  placeLotOffer,
  startLotMessageThread,
} from './src/controllers/lotController.js';
import {
  getVendorReviews,
  submitReview,
} from './src/controllers/reviewController.js';
import Lot from './src/models/Lot.js';
import Vendor from './src/models/Vendor.js';
import Order from './src/models/Order.js';
import Review from './src/models/Review.js';
import Bid from './src/models/Bid.js';
import Conversation from './src/models/Conversation.js';
import Message from './src/models/Message.js';
import User from './src/models/User.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_marketplace_2026';
process.env.JWT_EXPIRES_IN = '1h';

let passed = 0;
let failed = 0;

const assert = (condition, msg) => {
  if (condition) {
    console.log(`✅ [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${msg}`);
    failed++;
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

// Mock In-Memory Data
const mockVendors = [
  {
    _id: 'vnd_apex_001',
    companyName: 'Apex Recovery Co.',
    vendorName: 'Apex Recovery Co.',
    location: 'Detroit, MI',
    complianceLabel: 'ISO 14001',
    complianceCertifications: ['ISO 14001', 'R2v3'],
    createdAt: new Date('2023-10-15'),
  },
];

const mockLots = [
  {
    _id: 'lot_9044',
    lotId: '#AX-9044',
    title: 'Batch #8829 - 40 Tons Lead Scrap & VRLA Cells',
    material: 'Mixed VRLA & Industrial Lead Scrap',
    description: 'High-density drained industrial lead scrap',
    vendor: mockVendors[0],
    pricePerKg: 1.92,
    priceChangePercentage: 2.4,
    quantity: 40.0,
    unit: 'MT',
    leadPurity: 99.97,
    grade: 'Grade A',
    location: 'Detroit, MI',
    packagingDetails: ['Shrink-wrapped pallets'],
    shippingTerms: { termType: 'Ex-Works (EXW)', description: 'Pickup at Detroit yard' },
    complianceCertifications: ['ISO 14001'],
    status: 'Available',
    viewsCount: 15,
    save: async function () { return this; },
  },
  {
    _id: 'lot_9880',
    lotId: '#AX-9880',
    title: 'Batch #8810 - 120 Tons Soft Lead Ingots',
    material: 'Refined Soft Lead Ingots',
    vendor: mockVendors[0],
    pricePerKg: 2.31,
    quantity: 120.0,
    unit: 'MT',
    location: 'Detroit, MI',
    status: 'Ready for Pickup',
    save: async function () { return this; },
  },
];

const mockOrders = [];
const mockReviews = [];
const mockBids = [];
const mockConversations = [];
const mockMessages = [];

// Mocks
const createQuery = (execFn) => {
  const p = Promise.resolve().then(execFn);
  p.populate = () => p;
  p.sort = () => p;
  p.limit = () => p;
  p.select = () => p;
  return p;
};

Lot.countDocuments = async () => mockLots.length;
let lastLotQuery = null;
Lot.distinct = async (field) => [...new Set(mockLots.map((l) => l[field]).filter(Boolean))];
Lot.find = (q = {}) => createQuery(() => {
  lastLotQuery = q;
  if (q._id && q._id.$ne) {
    return mockLots.filter((l) => String(l._id) !== String(q._id.$ne));
  }
  return mockLots;
});
Lot.findById = (id) => createQuery(() => mockLots.find((l) => String(l._id) === String(id)) || null);
Lot.findOne = (q = {}) => createQuery(() => {
  if (q.lotId) return mockLots.find((l) => l.lotId.toLowerCase().includes(String(q.lotId).toLowerCase())) || mockLots[0];
  return mockLots[0] || null;
});

Vendor.findById = (id) => createQuery(() => mockVendors.find((v) => String(v._id) === String(id)) || null);
Vendor.findOne = () => createQuery(() => mockVendors[0]);

Order.find = (q = {}) => createQuery(() => mockOrders.filter((o) => {
  if (q.vendor && String(o.vendor) !== String(q.vendor)) return false;
  return true;
}));
Order.findOne = (q = {}) => createQuery(() => mockOrders.find((o) => {
  if (q.vendor && String(o.vendor) !== String(q.vendor)) return false;
  if (q.operator && String(o.operator) !== String(q.operator)) return false;
  if (q.status && o.status !== q.status) return false;
  return true;
}) || null);

Review.find = (q = {}) => createQuery(() => mockReviews.filter((r) => String(r.vendor) === String(q.vendor)));
Review.countDocuments = async (q = {}) => mockReviews.filter((r) => String(r.vendor) === String(q.vendor)).length;
Review.create = async (doc) => {
  const r = { _id: `rev_${Date.now()}`, ...doc, createdAt: new Date() };
  mockReviews.push(r);
  return r;
};

Bid.create = async (doc) => {
  const b = { _id: `bid_${Date.now()}`, ...doc, createdAt: new Date() };
  mockBids.push(b);
  return b;
};

Conversation.findOne = (q = {}) => createQuery(() => mockConversations.find((c) => String(c.vendor) === String(q.vendor)) || null);
Conversation.create = async (doc) => {
  const c = { _id: `conv_${Date.now()}`, ...doc, save: async function() { return this; } };
  mockConversations.push(c);
  return c;
};

Message.create = async (doc) => {
  const m = { _id: `msg_${Date.now()}`, ...doc, createdAt: new Date() };
  mockMessages.push(m);
  return m;
};

const runTests = async () => {
  console.log('\n====================================================');
  console.log('🧪 Starting Marketplace Lot Detail & Review Test Suite');
  console.log('====================================================\n');

  const operatorUser = { _id: '67bcb0010000000000000001', role: 'operator', fullName: 'Marcus Chen' };

  // Test 1: GET /api/lots
  const lotsRes = createMockRes();
  await getLots({ user: operatorUser, query: {} }, lotsRes, (err) => {});
  assert(lotsRes.statusCode === 200 && lotsRes.body?.lots?.length > 0, 'Lots List: Fetches active marketplace lots');
  assert(
    Array.isArray(lotsRes.body?.categories) && lotsRes.body.categories.length > 0,
    'Lots List: Returns material categories from real lot records'
  );
  assert(
    lastLotQuery?.isDraft?.$ne === true && lastLotQuery?.status?.$ne === 'draft',
    'Lots List: Vendor drafts are excluded from the marketplace query'
  );

  const specialRes = createMockRes();
  await getLots({ user: operatorUser, query: { search: 'Soft Lead (99.97%', material: 'Refined Soft Lead Ingots' } }, specialRes, (err) => {
    specialRes.statusCode = 500;
  });
  const searchSource = lastLotQuery?.$or?.[0]?.lotId?.source || '';
  assert(
    specialRes.statusCode === 200 && searchSource.includes('\(') &&
      lastLotQuery.material.source === '^Refined Soft Lead Ingots$',
    'Lots List: Search text is escaped (no 500 on special characters) and category matches exactly'
  );

  // Test 2: GET /api/lots/:id (Full Lot Details + Seller Metrics)
  const lotDetailRes = createMockRes();
  await getLotById({ params: { id: 'lot_9044' }, user: operatorUser }, lotDetailRes, (err) => {});
  assert(
    lotDetailRes.statusCode === 200 &&
    lotDetailRes.body?.lot?.lotId === '#AX-9044' &&
    lotDetailRes.body?.sellerSummary?.sellerName === 'Apex Recovery Co.' &&
    lotDetailRes.body?.sellerSummary?.certifiedOps === 'ISO 14001',
    'Lot Detail: Fetches full lot data, vendor details, and ISO certification badge'
  );

  // Test 3: POST /api/lots/:id/offers (Place Offer)
  const offerRes = createMockRes();
  await placeLotOffer(
    {
      params: { id: 'lot_9044' },
      user: operatorUser,
      body: { proposedRate: 1.95, proposedQuantity: 40, notes: 'Immediate delivery requested' },
    },
    offerRes,
    (err) => {}
  );
  assert(
    offerRes.statusCode === 201 &&
    offerRes.body?.bid?.proposedRate === 1.95 &&
    mockMessages.length > 0,
    'Place Offer: Creates real bid record and posts notification to vendor conversation'
  );

  // Test 4: POST /api/lots/:id/messages (Message Seller)
  const msgRes = createMockRes();
  await startLotMessageThread(
    {
      params: { id: 'lot_9044' },
      user: operatorUser,
      body: { initialMessage: 'Is this lot available for pickup this Friday?' },
    },
    msgRes,
    (err) => {}
  );
  assert(
    msgRes.statusCode === 200 && msgRes.body?.conversationId && msgRes.body?.message?.text.includes('Friday'),
    'Message Seller: Starts conversation thread and sends inquiry message to vendor'
  );

  // Test 5: Review Submission without completed order -> Blocked 403
  const unverifiedRevRes = createMockRes();
  await submitReview(
    {
      params: { vendorId: 'vnd_apex_001' },
      user: operatorUser,
      body: { rating: 5, title: 'Fake Review', content: 'Did not buy anything' },
    },
    unverifiedRevRes,
    (err) => {}
  );
  assert(
    unverifiedRevRes.statusCode === 403 && unverifiedRevRes.body?.message?.includes('verified order'),
    'Review Security: Blocked review submission (403) when user has no completed order'
  );

  // Test 6: Review Submission with verified completed order -> Succeeds 201
  mockOrders.push({
    _id: 'ord_delivered_100',
    vendor: 'vnd_apex_001',
    operator: operatorUser._id,
    status: 'Delivered',
  });

  const verifiedRevRes = createMockRes();
  await submitReview(
    {
      params: { vendorId: 'vnd_apex_001' },
      user: operatorUser,
      body: { rating: 5, title: 'Outstanding Quality', content: 'Assay purity verified 99.97% on our spectrometer.' },
    },
    verifiedRevRes,
    (err) => {}
  );
  assert(
    verifiedRevRes.statusCode === 201 &&
    verifiedRevRes.body?.review?.isVerifiedPurchase === true &&
    verifiedRevRes.body?.review?.rating === 5,
    'Review Verification: Allowed review submission (201) with Verified Purchase badge for completed buyer'
  );

  // Test 7: GET /api/reviews/vendor/:vendorId
  const getRevRes = createMockRes();
  await getVendorReviews({ params: { vendorId: 'vnd_apex_001' } }, getRevRes, (err) => {});
  assert(
    getRevRes.statusCode === 200 &&
    getRevRes.body?.reviews?.length > 0 &&
    getRevRes.body?.summary?.averageRating === 5,
    'Review Stats: Calculates live average rating and distribution accurately from real reviews'
  );

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');

  if (failed > 0) process.exit(1);
};

runTests();

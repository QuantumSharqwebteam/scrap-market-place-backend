import jwt from 'jsonwebtoken';
import {
  toggleLotBookmark,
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
import ListingOption from './src/models/ListingOption.js';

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
  if (q.lotId instanceof RegExp) return mockLots.find((l) => q.lotId.test(l.lotId)) || null;
  if (q.lotId) return mockLots.find((l) => l.lotId === q.lotId) || null;
  return mockLots[0] || null;
});

// Conversations / messages used for the vendor's average response time
const mockDetailConversations = [{ _id: 'conv_rt_1', vendor: 'vnd_apex_001' }];
const mockDetailMessages = [
  { conversation: 'conv_rt_1', senderRole: 'operator', createdAt: new Date('2026-05-01T10:00:00Z') },
  { conversation: 'conv_rt_1', senderRole: 'operator', createdAt: new Date('2026-05-01T10:05:00Z') },
  { conversation: 'conv_rt_1', senderRole: 'vendor', createdAt: new Date('2026-05-01T10:20:00Z') },
  { conversation: 'conv_rt_1', senderRole: 'operator', createdAt: new Date('2026-05-02T09:00:00Z') },
  { conversation: 'conv_rt_1', senderRole: 'vendor', createdAt: new Date('2026-05-02T09:10:00Z') },
];

Vendor.findById = (id) => createQuery(() => mockVendors.find((v) => String(v._id) === String(id)) || null);
Vendor.findOne = () => createQuery(() => mockVendors[0]);

Conversation.find = (q = {}) =>
  createQuery(() => mockDetailConversations.filter((c) => !q.vendor || String(c.vendor) === String(q.vendor)));
Message.find = (q = {}) =>
  createQuery(() =>
    mockDetailMessages
      .filter((m) => !q.conversation?.$in || q.conversation.$in.map(String).includes(String(m.conversation)))
      .sort((a, b) => a.createdAt - b.createdAt)
  );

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

// Filter options stored in the database
const mockOptions = [
  { category: 'region', value: 'north_america', label: 'North America', isActive: true, sortOrder: 1 },
  { category: 'region', value: 'europe', label: 'Europe', isActive: true, sortOrder: 2 },
  { category: 'purity_grade', value: 'pb_97', label: '97%+', defaultPurity: 97, isActive: true, sortOrder: 1 },
  { category: 'purity_grade', value: 'smeltable', label: 'Smeltable', defaultPurity: 0, isActive: true, sortOrder: 2 },
  { category: 'certification', value: 'ISO 14001', label: 'ISO 14001:2015', description: 'Environmental Management System', isActive: true },
];
ListingOption.find = (q = {}) =>
  createQuery(() => mockOptions.filter((o) => (!q.category || o.category === q.category) && o.isActive));

// Bid.find: supports { operator, lot: { $in } } used for "my latest bid"
Bid.find = (q = {}) =>
  createQuery(() =>
    mockBids
      .filter((b) => !q.operator || String(b.operator) === String(q.operator))
      .filter((b) => !q.lot?.$in || q.lot.$in.map(String).includes(String(b.lot)))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  );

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

  assert(
    lotsRes.body?.filters?.regions?.length === 2 && lotsRes.body?.filters?.purityGrades?.length === 2,
    'Lots List: Region and purity grade filter options come from the database'
  );

  // Filters build the expected query
  const filterRes = createMockRes();
  await getLots(
    {
      user: operatorUser,
      query: { materials: 'Refined Soft Lead Ingots,Mixed VRLA', region: 'europe', purityGrade: 'pb_97', minPrice: '1.5', maxPrice: '2.5' },
    },
    filterRes,
    () => { filterRes.statusCode = 500; }
  );
  assert(
    filterRes.statusCode === 200 &&
      lastLotQuery.material.$in.length === 2 &&
      lastLotQuery.region === 'europe' &&
      lastLotQuery.leadPurity.$gte === 97 &&
      lastLotQuery.pricePerKg.$gte === 1.5 && lastLotQuery.pricePerKg.$lte === 2.5,
    'Lots Filters: Materials, region, purity grade and price range applied to the query'
  );

  const smeltRes = createMockRes();
  await getLots({ user: operatorUser, query: { purityGrade: 'smeltable' } }, smeltRes, () => {});
  assert(smeltRes.statusCode === 200 && lastLotQuery.leadPurity === undefined, 'Lots Filters: "Smeltable" applies no minimum purity');

  const badGradeRes = createMockRes();
  await getLots({ user: operatorUser, query: { purityGrade: 'unobtainium' } }, badGradeRes, () => {});
  assert(badGradeRes.statusCode === 400, 'Lots Filters: Unknown purity grade rejected with 400');

  const zeroPriceRes = createMockRes();
  await getLots({ user: operatorUser, query: { minPrice: '5', maxPrice: '2' } }, zeroPriceRes, () => {});
  assert(zeroPriceRes.statusCode === 400, 'Lots Filters: Min price above max price rejected with 400');

  // "Current bid" shows only this operator's own latest bid
  const firstLot = mockLots[0];
  mockBids.push(
    { _id: 'b_old', operator: operatorUser._id, lot: firstLot._id, unitPricePerKg: 1.7, status: 'pending', createdAt: new Date('2026-01-01') },
    { _id: 'b_new', operator: operatorUser._id, lot: firstLot._id, unitPricePerKg: 1.85, status: 'countered', createdAt: new Date('2026-02-01') },
    { _id: 'b_other', operator: '67bcb0010000000000000999', lot: firstLot._id, unitPricePerKg: 9.99, status: 'pending', createdAt: new Date('2026-03-01') }
  );
  const bidRes = createMockRes();
  await getLots({ user: operatorUser, query: {} }, bidRes, () => {});
  const withBid = bidRes.body.lots.find((l) => String(l._id) === String(firstLot._id));
  assert(
    withBid?.myLatestBid?.unitPricePerKg === 1.85 && withBid.myLatestBid.status === 'countered',
    "Lots List: myLatestBid is the operator's own most recent bid (other buyers' bids hidden)"
  );
  mockBids.splice(mockBids.findIndex((b) => b._id === 'b_old'), 3);

  // Bookmark toggle persists on the user record
  const bookmarkUser = { _id: operatorUser._id, bookmarkedLots: [], save: async function () { return this; } };
  const originalUserFindById = User.findById;
  User.findById = () => ({ select: () => Promise.resolve(bookmarkUser) });
  const bmOn = createMockRes();
  await toggleLotBookmark({ user: operatorUser, params: { id: '67bcb0010000000000000abc' } }, bmOn, (e) => e && console.error(e));
  const bmOff = createMockRes();
  await toggleLotBookmark({ user: operatorUser, params: { id: '67bcb0010000000000000abc' } }, bmOff, () => {});
  const bmBad = createMockRes();
  await toggleLotBookmark({ user: operatorUser, params: { id: 'not-an-id' } }, bmBad, () => {});
  User.findById = originalUserFindById;
  assert(
    bmOn.body?.bookmarked === true && bmOff.body?.bookmarked === false && bookmarkUser.bookmarkedLots.length === 0 &&
      bmBad.statusCode === 400,
    'Bookmarks: Toggle on/off persists to the user and rejects invalid IDs'
  );

  const listWithBookmark = createMockRes();
  await getLots({ user: { ...operatorUser, bookmarkedLots: [mockLots[0]._id] }, query: {} }, listWithBookmark, () => {});
  assert(
    listWithBookmark.body.lots.find((l) => String(l._id) === String(mockLots[0]._id))?.isBookmarked === true,
    'Bookmarks: Lots list flags lots bookmarked by the current user'
  );

  const specialRes = createMockRes();
  await getLots({ user: operatorUser, query: { search: 'Soft Lead (99.97%', material: 'Refined Soft Lead Ingots' } }, specialRes, (err) => {
    specialRes.statusCode = 500;
  });
  const searchSource = lastLotQuery?.$or?.[0]?.lotId?.source || '';
  assert(
    specialRes.statusCode === 200 && searchSource.includes('\(') &&
      lastLotQuery.material.$in[0].source === '^Refined Soft Lead Ingots$',
    'Lots List: Search text is escaped (no 500 on special characters) and category matches exactly'
  );

  // Test 2: GET /api/lots/:id (Full Lot Details + Seller Metrics)
  const lotDetailRes = createMockRes();
  await getLotById({ params: { id: 'AX-9044' }, user: operatorUser }, lotDetailRes, (err) => err && console.error(err));
  const certs = lotDetailRes.body?.lot?.certifications || [];
  assert(
    lotDetailRes.statusCode === 200 &&
    lotDetailRes.body?.lot?.lotId === '#AX-9044' &&
    lotDetailRes.body?.sellerSummary?.sellerName === 'Apex Recovery Co.' &&
    certs.find((c) => c.name === 'ISO 14001')?.description === 'Environmental Management System',
    'Lot Detail: Fetches full lot data, vendor details, and certification details from the catalog'
  );

  // Photo management is offered only to the vendor who owns the lot
  const ownerDetailRes = createMockRes();
  await getLotById(
    { params: { id: 'AX-9044' }, user: { _id: 'u_vendor', role: 'vendor' }, vendorId: 'vnd_apex_001' },
    ownerDetailRes,
    () => {}
  );
  assert(
    lotDetailRes.body.lot.canEditPhotos === false && lotDetailRes.body.lot.photoLimits === undefined,
    'Lot Detail: Operators are not offered photo management'
  );
  assert(
    ownerDetailRes.body.lot.canEditPhotos === true &&
      ownerDetailRes.body.lot.photoLimits?.maxPhotos > 0 &&
      ownerDetailRes.body.lot.photoLimits.acceptedTypes.includes('image/jpeg'),
    'Lot Detail: Owning vendor receives canEditPhotos and the server-defined photo limits'
  );

  // No fabricated seller metrics: counts and rates come from real records
  const summary = lotDetailRes.body?.sellerSummary || {};
  assert(
    summary.reviewCount === lotDetailRes.body.reviewsSummary.reviews.length &&
      lotDetailRes.body.reviewsSummary.totalReviews === summary.reviewCount,
    'Lot Detail: Review count is the real number of reviews (no padded display count)'
  );
  assert(
    summary.avgResponseMinutes === 15,
    'Lot Detail: Average response time calculated from real messages (20 and 10 min replies = 15 min)'
  );

  // Unknown lot IDs return 404 instead of silently showing another lot
  const missingRes = createMockRes();
  await getLotById({ params: { id: 'AX-0000' }, user: operatorUser }, missingRes, () => {});
  assert(missingRes.statusCode === 404, 'Lot Detail: Unknown lot ID returns 404');

  const trickyRes = createMockRes();
  await getLotById({ params: { id: 'AX-(9044' }, user: operatorUser }, trickyRes, () => { trickyRes.statusCode = 500; });
  assert(trickyRes.statusCode === 404, 'Lot Detail: Special characters in lot ID are escaped (404, not 500)');

  // Drafts are hidden from everyone except the owning vendor
  mockLots[0].isDraft = true;
  const draftRes = createMockRes();
  await getLotById({ params: { id: 'AX-9044' }, user: operatorUser }, draftRes, () => {});
  const ownerRes = createMockRes();
  await getLotById(
    { params: { id: 'AX-9044' }, user: { _id: 'u_vendor', role: 'vendor' }, vendorId: 'vnd_apex_001' },
    ownerRes,
    () => {}
  );
  mockLots[0].isDraft = false;
  assert(draftRes.statusCode === 404 && ownerRes.statusCode === 200, 'Lot Detail: Draft lots visible only to the owning vendor');

  // Weekly price change and estimated total value are calculated, never defaulted
  const originalHistory = mockLots[0].priceHistory;
  const originalPrice = mockLots[0].pricePerKg;
  mockLots[0].pricePerKg = 2.2;
  mockLots[0].priceHistory = [
    { date: new Date(Date.now() - 10 * 86400000), price: 2.0 },
    { date: new Date(Date.now() - 2 * 86400000), price: 2.1 },
  ];
  const priceRes = createMockRes();
  await getLotById({ params: { id: 'AX-9044' }, user: operatorUser }, priceRes, () => {});
  mockLots[0].priceHistory = [];
  const noHistRes = createMockRes();
  await getLotById({ params: { id: 'AX-9044' }, user: operatorUser }, noHistRes, () => {});
  mockLots[0].priceHistory = originalHistory;
  mockLots[0].pricePerKg = originalPrice;
  assert(
    priceRes.body?.lot?.priceChange?.percent === 10 && noHistRes.body?.lot?.priceChange === null,
    'Lot Detail: Weekly price change calculated from price history (null when no history)'
  );
  const detailLot = lotDetailRes.body.lot;
  assert(
    detailLot.estimatedTotalValue === Number((detailLot.quantity * 1000 * detailLot.pricePerKg).toFixed(2)),
    'Lot Detail: Estimated total value = quantity (MT to kg) x price per kg'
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
  const orderMessages = mockMessages.filter((m) => String(m.conversation) === String(offerRes.body?.conversationId));
  assert(
    offerRes.statusCode === 201 &&
    offerRes.body?.bid?.unitPricePerKg === 1.95 &&
    offerRes.body?.bid?.quantityMT === 40 &&
    offerRes.body?.bid?.amount === 78000 &&
    offerRes.body?.bid?.currentTurn === 'vendor' &&
    Boolean(offerRes.body?.conversationId),
    'Place Order: Creates the order request with price, quantity and total, and returns the conversation id'
  );
  assert(
    orderMessages.length === 2 &&
    orderMessages[0].type === 'text' &&
    orderMessages[0].content.includes('40 MT') && orderMessages[0].content.includes('₹1.95/kg') &&
    orderMessages[1].type === 'bid_received' &&
    orderMessages[1].content === 'NEW ORDER RECEIVED: ₹78,000.00 INR' &&
    orderMessages.every((m) => m.senderRole === 'operator' && m.senderName && m.sender),
    'Place Order: Posts the opening message and the "NEW ORDER RECEIVED" banner into the seller thread'
  );
  assert(
    mockConversations.find((c) => String(c._id) === String(offerRes.body?.conversationId))?.lotTitle ===
      `${mockLots[0].lotId} - 40 MT ${mockLots[0].material}`,
    'Place Order: Conversation carries the lot / batch subtitle for the conversation list'
  );
  const zeroOrderPriceRes = createMockRes();
  await placeLotOffer(
    { params: { id: 'lot_9044' }, user: operatorUser, body: { proposedRate: 0, proposedQuantity: 10 } },
    zeroOrderPriceRes,
    () => {}
  );
  assert(
    zeroOrderPriceRes.statusCode === 400 && zeroOrderPriceRes.body?.message === 'Order price must be greater than zero',
    'Place Order: A zero price is rejected with a clear message'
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
    msgRes.statusCode === 200 && msgRes.body?.conversationId && msgRes.body?.message?.content.includes('Friday') &&
      msgRes.body.message.type === 'text' && msgRes.body.message.senderRole === 'operator' &&
      msgRes.body.message.senderName === 'Marcus Chen' && msgRes.body.message.sender,
    'Message Seller: Starts conversation thread and sends inquiry message to vendor (valid message fields)'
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

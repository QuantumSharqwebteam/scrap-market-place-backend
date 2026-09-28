import jwt from 'jsonwebtoken';
import { getVendorSalesHistory, getVendorOrderDocument } from './src/controllers/vendorPortalController.js';
import { getOrders } from './src/controllers/orderController.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_marketplace_2026';
process.env.JWT_EXPIRES_IN = '1h';

let passedCount = 0;
let failedCount = 0;

const assert = (condition, message, detail = '') => {
  if (condition) {
    console.log(`✅ [PASS] ${message}`);
    passedCount++;
  } else {
    console.error(`❌ [FAIL] ${message} - ${detail}`);
    failedCount++;
  }
};

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    setHeader(key, val) {
      this.headers[key] = val;
      return this;
    },
    send(data) {
      this.body = data;
      return this;
    },
  };
  return res;
};

// In-Memory Database Simulation
const memoryDB = {
  users: [
    { _id: '67bcb0010000000000000001', role: 'operator', fullName: 'Operator One', email: 'op1@test.com' },
    { _id: '67bcb0010000000000000002', role: 'vendor', fullName: 'Jimmy Vendor', email: 'jimmy_vendor@gmail.com', vendor: '67bcb0020000000000000001' },
    { _id: '67bcb0010000000000000003', role: 'vendor', fullName: 'Other Vendor', email: 'other_vendor@gmail.com', vendor: '67bcb0020000000000000002' },
  ],
  vendors: [
    {
      _id: '67bcb0020000000000000001',
      companyName: 'Apex Recovery Co.',
      vendorName: 'Apex Recovery Co.',
      location: 'Detroit, MI',
    },
    {
      _id: '67bcb0020000000000000002',
      companyName: 'Metals Direct Inc.',
      vendorName: 'Metals Direct Inc.',
      location: 'Chicago, IL',
    },
  ],
  orders: [
    // Vendor 1 Orders (12 orders to test pagination > 10)
    {
      _id: '67bcb0030000000000000001',
      orderId: '#ORD-4402',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Mixed VRLA Batteries',
      quantity: 24.5,
      purity: 98.2,
      buyerName: 'Standard Lead Corp',
      unit: 'MT',
      status: 'Completed',
      value: 42500,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4402-manifest.pdf',
      createdAt: new Date('2023-10-24T14:30:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000002',
      orderId: '#ORD-4398',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'High-Purity Soft Lead',
      quantity: 18.0,
      purity: 99.9,
      buyerName: 'EcoBattery Recycling',
      unit: 'MT',
      status: 'In-Transit',
      value: 64200,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4398-manifest.pdf',
      createdAt: new Date('2023-10-22T09:15:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000003',
      orderId: '#ORD-4385',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Battery Lugs & Terminal Mix',
      quantity: 5.2,
      purity: 92.0,
      buyerName: 'Midwest Smelting',
      unit: 'MT',
      status: 'Dispatched',
      value: 8940,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4385-manifest.pdf',
      createdAt: new Date('2023-10-15T11:45:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000004',
      orderId: '#ORD-4377',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Mixed VRLA Batteries',
      quantity: 30.0,
      purity: 98.0,
      buyerName: 'Standard Lead Corp',
      unit: 'MT',
      status: 'Cancelled',
      value: 51000,
      currency: 'USD',
      manifestDocUrl: '',
      createdAt: new Date('2023-10-10T16:20:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000005',
      orderId: '#ORD-4362',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'High-Purity Soft Lead',
      quantity: 12.5,
      purity: 99.9,
      buyerName: 'PureVolt Smelting',
      unit: 'MT',
      status: 'Completed',
      value: 44750,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4362-manifest.pdf',
      createdAt: new Date('2023-10-05T08:00:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000006',
      orderId: '#ORD-4355',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Industrial Battery Plates',
      quantity: 16.8,
      purity: 97.5,
      buyerName: 'American Battery Foundry',
      unit: 'MT',
      status: 'Completed',
      value: 36960,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4355-manifest.pdf',
      createdAt: new Date('2023-09-28T13:10:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000007',
      orderId: '#ORD-4340',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Remelted Lead Bullion',
      quantity: 22.4,
      purity: 99.4,
      buyerName: 'EcoBattery Recycling',
      unit: 'MT',
      status: 'Completed',
      value: 53760,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4340-manifest.pdf',
      createdAt: new Date('2023-09-19T10:30:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000008',
      orderId: '#ORD-4328',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Lead Dross & Skimmings',
      quantity: 8.5,
      purity: 88.5,
      buyerName: 'Midwest Smelting',
      unit: 'MT',
      status: 'Completed',
      value: 12750,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4328-manifest.pdf',
      createdAt: new Date('2023-09-12T15:40:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000009',
      orderId: '#ORD-4315',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Mixed VRLA Batteries',
      quantity: 28.0,
      purity: 98.1,
      buyerName: 'Standard Lead Corp',
      unit: 'MT',
      status: 'Completed',
      value: 47600,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4315-manifest.pdf',
      createdAt: new Date('2023-09-03T09:00:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000010',
      orderId: '#ORD-4302',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'High-Purity Soft Lead',
      quantity: 15.0,
      purity: 99.9,
      buyerName: 'PureVolt Smelting',
      unit: 'MT',
      status: 'Completed',
      value: 52500,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4302-manifest.pdf',
      createdAt: new Date('2023-08-25T14:15:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000011',
      orderId: '#ORD-4290',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Cable Sheathing Scrap',
      quantity: 11.2,
      purity: 96.0,
      buyerName: 'EcoBattery Recycling',
      unit: 'MT',
      status: 'Completed',
      value: 23520,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/ORD-4290-manifest.pdf',
      createdAt: new Date('2023-08-18T11:20:00.000Z'),
    },
    {
      _id: '67bcb0030000000000000012',
      orderId: '#ORD-4281',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000001',
      commodity: 'Battery Terminals & Connectors',
      quantity: 6.4,
      purity: 91.5,
      buyerName: 'Midwest Smelting',
      unit: 'MT',
      status: 'Cancelled',
      value: 9920,
      currency: 'USD',
      manifestDocUrl: '',
      createdAt: new Date('2023-08-10T16:00:00.000Z'),
    },

    // Vendor 2 Orders (Belongs to Other Vendor)
    {
      _id: '67bcb0030000000000000099',
      orderId: '#ORD-9999',
      operator: '67bcb0010000000000000001',
      vendor: '67bcb0020000000000000002',
      commodity: 'Confidential Other Vendor Material',
      quantity: 99.0,
      purity: 99.9,
      buyerName: 'Secret Buyer',
      unit: 'MT',
      status: 'Completed',
      value: 999999,
      currency: 'USD',
      manifestDocUrl: 'https://scrap-market-place.s3.amazonaws.com/manifests/secret.pdf',
      createdAt: new Date('2023-10-01T00:00:00.000Z'),
    },
  ],
};

// Mock mongoose queries for pure unit testing
import Order from './src/models/Order.js';

Order.countDocuments = async (query = {}) => {
  return memoryDB.orders.filter((o) => {
    if (query.vendor && o.vendor !== query.vendor) return false;
    if (query.status) {
      if (typeof query.status === 'object' && query.status.$in) {
        if (!query.status.$in.includes(o.status)) return false;
      } else if (o.status !== query.status) return false;
    }
    if (query.commodity) {
      if (query.commodity.$regex) {
        if (!new RegExp(query.commodity.$regex).test(o.commodity)) return false;
      } else if (query.commodity instanceof RegExp) {
        if (!query.commodity.test(o.commodity)) return false;
      } else if (o.commodity !== query.commodity) return false;
    }
    if (query.purity) {
      if (query.purity.$gte !== undefined && o.purity < query.purity.$gte) return false;
      if (query.purity.$lte !== undefined && o.purity > query.purity.$lte) return false;
    }
    if (query.value) {
      if (query.value.$gte !== undefined && o.value < query.value.$gte) return false;
      if (query.value.$lte !== undefined && o.value > query.value.$lte) return false;
    }
    if (query.createdAt) {
      if (query.createdAt.$gte && o.createdAt < query.createdAt.$gte) return false;
      if (query.createdAt.$lte && o.createdAt > query.createdAt.$lte) return false;
    }
    if (query.$or) {
      const match = query.$or.some((clause) => {
        if (clause.orderId && clause.orderId.$regex) return new RegExp(clause.orderId.$regex, 'i').test(o.orderId);
        if (clause.commodity && clause.commodity.$regex) return new RegExp(clause.commodity.$regex, 'i').test(o.commodity);
        if (clause.buyerName && clause.buyerName.$regex) return new RegExp(clause.buyerName.$regex, 'i').test(o.buyerName);
        return false;
      });
      if (!match) return false;
    }
    return true;
  }).length;
};

Order.distinct = async (field, query = {}) => {
  const filtered = memoryDB.orders.filter((o) => !query.vendor || o.vendor === query.vendor);
  return [...new Set(filtered.map((o) => o[field]))];
};

Order.find = (query = {}) => {
  const findFilter = (o) => {
    if (query.vendor && o.vendor !== query.vendor) return false;
    if (query.status) {
      if (typeof query.status === 'object' && query.status.$in) {
        if (!query.status.$in.includes(o.status)) return false;
      } else if (o.status !== query.status) return false;
    }
    if (query.commodity) {
      if (query.commodity.$regex) {
        if (!new RegExp(query.commodity.$regex).test(o.commodity)) return false;
      } else if (query.commodity instanceof RegExp) {
        if (!query.commodity.test(o.commodity)) return false;
      } else if (o.commodity !== query.commodity) return false;
    }
    if (query.purity) {
      if (query.purity.$gte !== undefined && o.purity < query.purity.$gte) return false;
      if (query.purity.$lte !== undefined && o.purity > query.purity.$lte) return false;
    }
    if (query.value) {
      if (query.value.$gte !== undefined && o.value < query.value.$gte) return false;
      if (query.value.$lte !== undefined && o.value > query.value.$lte) return false;
    }
    if (query.createdAt) {
      if (query.createdAt.$gte && o.createdAt < query.createdAt.$gte) return false;
      if (query.createdAt.$lte && o.createdAt > query.createdAt.$lte) return false;
    }
    if (query.$or) {
      const match = query.$or.some((clause) => {
        if (clause.orderId && clause.orderId.$regex) return new RegExp(clause.orderId.$regex, 'i').test(o.orderId);
        if (clause.commodity && clause.commodity.$regex) return new RegExp(clause.commodity.$regex, 'i').test(o.commodity);
        if (clause.buyerName && clause.buyerName.$regex) return new RegExp(clause.buyerName.$regex, 'i').test(o.buyerName);
        return false;
      });
      if (!match) return false;
    }
    return true;
  };

  let results = memoryDB.orders.filter(findFilter);

  const chain = {
    _populateField: null,
    _sortOpt: null,
    _skipVal: 0,
    _limitVal: 100,
    populate(field, select) {
      this._populateField = field;
      return this;
    },
    sort(opt) {
      this._sortOpt = opt;
      if (opt && opt.createdAt) {
        results.sort((a, b) => (opt.createdAt === 1 ? a.createdAt - b.createdAt : b.createdAt - a.createdAt));
      }
      return this;
    },
    skip(val) {
      this._skipVal = val;
      return this;
    },
    limit(val) {
      this._limitVal = val;
      return this;
    },
    lean() {
      const sliced = results.slice(this._skipVal, this._skipVal + this._limitVal);
      return sliced.map((o) => {
        const copy = { ...o };
        if (this._populateField === 'operator') {
          copy.operator = memoryDB.users.find((u) => u._id === o.operator) || null;
        }
        return copy;
      });
    },
  };
  return chain;
};

Order.findOne = async (query = {}) => {
  const found = memoryDB.orders.find((o) => {
    if (query._id && o._id !== query._id) return false;
    if (query.vendor && o.vendor !== query.vendor) return false;
    return true;
  });
  return found || null;
};

async function runSalesHistoryTests() {
  console.log('\n====================================================');
  console.log('🧪 Starting Vendor Sales History Backend Test Suite');
  console.log('====================================================\n');

  const vendorUser = memoryDB.users[1]; // jimmy_vendor (vendor: 67bcb0020000000000000001)
  const otherVendor = memoryDB.users[2]; // other_vendor (vendor: 67bcb0020000000000000002)

  // TEST 1: Tenant Data Isolation
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Vendor 1 successfully queries sales history');
    assert(res.body.orders.length === 10, 'Page 1 returns 10 items (server-side pagination 10 per page)');
    assert(res.body.pagination.totalOrders === 12, 'Total orders count for Vendor 1 is accurately 12');
    assert(res.body.pagination.totalPages === 2, 'Total pages calculated as 2');
    
    // Check that Vendor 1 CANNOT see Vendor 2's order (#ORD-9999)
    const hasOtherVendorOrder = res.body.orders.some((o) => o.orderId === '#ORD-9999');
    assert(!hasOtherVendorOrder, 'Vendor 1 CANNOT see Vendor 2 orders (Tenant Isolation Verified)');
  }

  // TEST 2: Attempting to bypass tenant boundary with query params
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { vendorId: otherVendor.vendor, page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(
      res.body.pagination.totalOrders === 12,
      'Vendor cannot change vendorId query param to access another vendor data'
    );
  }

  // TEST 3: Status Filter (Completed)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { status: 'Completed', page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Status filter query succeeds');
    const allCompleted = res.body.orders.every((o) => o.status === 'Completed');
    assert(allCompleted, 'All returned orders have Completed status');
  }

  // TEST 4: Material Type Filter (High-Purity Soft Lead)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { material: 'High-Purity Soft Lead', page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Material type filter succeeds');
    const allMatchingMaterial = res.body.orders.every((o) => o.materialType.includes('High-Purity Soft Lead'));
    assert(allMatchingMaterial, 'All returned orders match the filtered material type');
  }

  // TEST 5: Purity & Value Range Filtering
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { minPurity: 99.0, minValue: 40000, page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Purity & Value range filter succeeds');
    const validRanges = res.body.orders.every((o) => o.purity >= 99.0 && o.value >= 40000);
    assert(validRanges, 'All returned orders satisfy minPurity >= 99.0% and minValue >= $40,000');
  }

  // TEST 6: Search Filter (by Order ID #ORD-4385)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { search: 'ORD-4385', page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Search query succeeds');
    assert(res.body.orders.length === 1, 'Search found exact matching order');
    assert(res.body.orders[0].orderId === '#ORD-4385', 'Found order #ORD-4385');
    assert(res.body.orders[0].buyer === 'Midwest Smelting', 'Correct buyer counterparty populated');
  }

  // TEST 7: Order Document Endpoint (Valid active order)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      params: { id: '67bcb0030000000000000001' }, // #ORD-4402 (Completed with doc)
      query: { download: 'false' },
    };
    const res = createMockRes();
    await getVendorOrderDocument(req, res, () => {});

    assert(res.statusCode === 200, 'Document view URL generated for completed order');
    assert(Boolean(res.body.documentUrl), 'Document URL is present and secure');
  }

  // TEST 8: Order Document Endpoint (Cancelled Order rejection)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      params: { id: '67bcb0030000000000000004' }, // #ORD-4377 (Cancelled)
      query: { download: 'false' },
    };
    const res = createMockRes();
    await getVendorOrderDocument(req, res, () => {});

    assert(res.statusCode === 400, 'Cancelled order document request rejected with 400 Bad Request');
  }

  // TEST 9: Order Document Endpoint (Cross-tenant security check)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      params: { id: '67bcb0030000000000000099' }, // Order belonging to Vendor 2
      query: { download: 'false' },
    };
    const res = createMockRes();
    await getVendorOrderDocument(req, res, () => {});

    assert(res.statusCode === 404, 'Vendor 1 cannot access Vendor 2 order document (404 Not Found)');
  }

  // TEST 10: Date Range Validation (Inverted dates handled gracefully)
  {
    const req = {
      user: vendorUser,
      vendorId: vendorUser.vendor,
      query: { startDate: '2023-10-31', endDate: '2023-01-01', page: 1, limit: 10 },
    };
    const res = createMockRes();
    await getVendorSalesHistory(req, res, () => {});

    assert(res.statusCode === 200, 'Inverted dates handled gracefully without crash');
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('====================================================\n');

  if (failedCount > 0) process.exit(1);
}

runSalesHistoryTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});

import jwt from 'jsonwebtoken';
import { createOrder, getOrders, getOrderStats, updateOrderStatus, uploadOrderDocument } from './src/controllers/orderController.js';
import { protect, authorize } from './src/middleware/authMiddleware.js';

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
    { _id: '67bcb0010000000000000002', role: 'operator', fullName: 'Operator Two', email: 'op2@test.com' },
    { _id: '67bcb0010000000000000003', role: 'vendor', fullName: 'Vendor User', email: 'vendor@test.com' },
  ],
  vendors: [
    {
      _id: '67bcb0020000000000000001',
      addedBy: '67bcb0010000000000000001',
      companyName: 'Apex Recovery Co.',
      vendorName: 'Apex Recovery Co.',
      location: 'Detroit, MI',
      materialType: 'Lead-Acid Batteries',
      complianceStatus: 'compliant',
    },
    {
      _id: '67bcb0020000000000000002',
      addedBy: '67bcb0010000000000000001',
      companyName: 'Metals Direct Inc.',
      vendorName: 'Metals Direct Inc.',
      location: 'Chicago, IL',
      materialType: 'Lead Bullion (99%)',
      complianceStatus: 'compliant',
    },
    {
      _id: '67bcb0020000000000000003',
      addedBy: '67bcb0010000000000000001',
      companyName: 'CleanCycle Group',
      vendorName: 'CleanCycle Group',
      location: 'Houston, TX',
      materialType: 'Refined Lead Ingots',
      complianceStatus: 'pending',
    },
    {
      _id: '67bcb0020000000000000004',
      addedBy: '67bcb0010000000000000001',
      companyName: 'Horizon Recycling',
      vendorName: 'Horizon Recycling',
      location: 'Phoenix, AZ',
      materialType: 'Lead Dross',
      complianceStatus: 'compliant',
    },
  ],
  orders: [],
};

// Mock Order & Vendor models
import Order from './src/models/Order.js';
import Vendor from './src/models/Vendor.js';

Vendor.findOne = async function (filter) {
  return memoryDB.vendors.find((v) => {
    if (filter._id && v._id.toString() !== filter._id.toString()) return false;
    if (filter.addedBy && v.addedBy.toString() !== filter.addedBy.toString()) return false;
    return true;
  }) || null;
};

Order.create = async function (data) {
  const orderId = data.orderId || `#ORD-${Math.floor(1000 + Math.random() * 9000)}`;
  const record = {
    _id: `67bcb003000000000000000${memoryDB.orders.length + 1}`,
    ...data,
    orderId,
    createdAt: new Date(),
    updatedAt: new Date(),
    trackingHistory: data.trackingHistory || [],
    save: async function () {
      return this;
    },
  };
  memoryDB.orders.push(record);
  return record;
};

Order.find = function (filter = {}) {
  let list = memoryDB.orders.filter((o) => {
    if (filter.operator && o.operator.toString() !== filter.operator.toString()) return false;
    if (filter.status && o.status !== filter.status) return false;
    return true;
  });

  const queryObj = {
    populate: function () {
      return queryObj;
    },
    sort: function (sortOpts) {
      return queryObj;
    },
    lean: async function () {
      return list.map((o) => {
        const v = memoryDB.vendors.find((vend) => vend._id.toString() === o.vendor.toString());
        return { ...o, vendor: v };
      });
    },
  };
  return queryObj;
};

Order.findById = function (id) {
  const o = memoryDB.orders.find((ord) => ord._id.toString() === id.toString());
  return {
    populate: function () {
      return {
        populate: function () {
          return {
            lean: async function () {
              const v = memoryDB.vendors.find((vend) => vend._id.toString() === o.vendor.toString());
              return { ...o, vendor: v };
            },
          };
        },
        lean: async function () {
          const v = memoryDB.vendors.find((vend) => vend._id.toString() === o.vendor.toString());
          return { ...o, vendor: v };
        },
      };
    },
    lean: async function () {
      return o;
    },
  };
};

Order.findOne = async function (filter) {
  const o = memoryDB.orders.find((ord) => {
    if (filter._id && ord._id.toString() !== filter._id.toString()) return false;
    if (filter.operator && ord.operator.toString() !== filter.operator.toString()) return false;
    return true;
  });
  if (!o) return null;
  return {
    ...o,
    save: async function () {
      const idx = memoryDB.orders.findIndex((item) => item._id.toString() === o._id.toString());
      if (idx !== -1) memoryDB.orders[idx] = this;
      return this;
    },
  };
};

const runOrderTests = async () => {
  console.log('\n====================================================');
  console.log('🧪 Starting Order Tracking & Procurement Test Suite');
  console.log('====================================================\n');

  const op1 = memoryDB.users[0];
  const op2 = memoryDB.users[1];
  const vendorUser = memoryDB.users[2];

  // 1. Validation check on Create Order
  {
    const req = { user: op1, body: { commodity: 'Lead-Acid Batteries' } }; // missing vendorId and quantity
    const res = createMockRes();
    await createOrder(req, res, () => {});
    assert(res.statusCode === 400, 'Validation: Missing required vendorId rejected with 400');
  }

  // 2. Create 4 Orders matching reference design
  let order1, order2, order3, order4;
  {
    // Order 1: #ORD-4402, Apex Recovery Co., Lead-Acid Batteries, 22.0 MT, On the Way, Oct 24, 2024, $42,240
    const req1 = {
      user: op1,
      body: {
        orderId: '#ORD-4402',
        vendorId: memoryDB.vendors[0]._id,
        commodity: 'Lead-Acid Batteries',
        quantity: 22.0,
        status: 'On the Way',
        expectedDate: '2024-10-24',
        value: 42240,
      },
    };
    const res1 = createMockRes();
    await createOrder(req1, res1, () => {});
    order1 = res1.body?.order;
    assert(res1.statusCode === 201 && order1?.orderId === '#ORD-4402', 'Create: Order #ORD-4402 created in "On the Way" status');

    // Order 2: #ORD-4398, Metals Direct Inc., Lead Bullion (99%), 45.5 MT, Delivered, Oct 20, 2024, $105,105
    const req2 = {
      user: op1,
      body: {
        orderId: '#ORD-4398',
        vendorId: memoryDB.vendors[1]._id,
        commodity: 'Lead Bullion (99%)',
        quantity: 45.5,
        status: 'Delivered',
        expectedDate: '2024-10-20',
        value: 105105,
      },
    };
    const res2 = createMockRes();
    await createOrder(req2, res2, () => {});
    order2 = res2.body?.order;
    assert(res2.statusCode === 201 && order2?.status === 'Delivered', 'Create: Order #ORD-4398 created in "Delivered" status');

    // Order 3: #ORD-4410, CleanCycle Group, Refined Lead Ingots, 15.2 MT, Processing, Nov 02, 2024, $35,112
    const req3 = {
      user: op1,
      body: {
        orderId: '#ORD-4410',
        vendorId: memoryDB.vendors[2]._id,
        commodity: 'Refined Lead Ingots',
        quantity: 15.2,
        status: 'Processing',
        expectedDate: '2024-11-02',
        value: 35112,
      },
    };
    const res3 = createMockRes();
    await createOrder(req3, res3, () => {});
    order3 = res3.body?.order;
    assert(res3.statusCode === 201 && order3?.status === 'Processing', 'Create: Order #ORD-4410 created in "Processing" status');

    // Order 4: #ORD-4415, Horizon Recycling, Lead Dross, 30.0 MT, Awaiting Docs, null/TBD, $57,000
    const req4 = {
      user: op1,
      body: {
        orderId: '#ORD-4415',
        vendorId: memoryDB.vendors[3]._id,
        commodity: 'Lead Dross',
        quantity: 30.0,
        status: 'Awaiting Docs',
        expectedDate: null,
        value: 57000,
      },
    };
    const res4 = createMockRes();
    await createOrder(req4, res4, () => {});
    order4 = res4.body?.order;
    assert(res4.statusCode === 201 && order4?.status === 'Awaiting Docs', 'Create: Order #ORD-4415 created in "Awaiting Docs" status (Expected: TBD)');
  }

  // 3. Fetch Orders Summary Stats
  {
    const req = { user: op1 };
    const res = createMockRes();
    await getOrderStats(req, res, () => {});
    const stats = res.body?.stats;
    const expectedMT = 22.0 + 45.5 + 15.2 + 30.0; // 112.7 MT
    const expectedValue = 42240 + 105105 + 35112 + 57000; // $239,457
    assert(
      res.statusCode === 200 &&
        stats?.activeShipments === 1 && // 1 On the Way
        stats?.pendingVerification === 1 && // 1 Awaiting Docs
        stats?.totalProcurementMT === 112.7 &&
        stats?.totalProcurementValue === 239457,
      `Stats: Computed 1 Active Shipment, 1 Pending Verification, ${stats?.totalProcurementMT} MT, and $${stats?.totalProcurementValue} USD value accurately from database`
    );
  }

  // 4. Tab Status Filtering (IN-TRANSIT -> On the Way)
  {
    const req = { user: op1, query: { status: 'in-transit' } };
    const res = createMockRes();
    await getOrders(req, res, () => {});
    const orders = res.body?.orders;
    assert(
      res.statusCode === 200 && orders.length === 1 && orders[0].orderId === '#ORD-4402',
      'Filter: Tab "IN-TRANSIT" correctly filters to "On the Way" order (#ORD-4402)'
    );
  }

  // 5. Search Filtering
  {
    const req = { user: op1, query: { search: 'CleanCycle' } };
    const res = createMockRes();
    await getOrders(req, res, () => {});
    const orders = res.body?.orders;
    assert(
      res.statusCode === 200 && orders.length === 1 && orders[0].orderId === '#ORD-4410',
      'Search: Query "CleanCycle" accurately matches order #ORD-4410 by vendor name'
    );
  }

  // 6. Document Upload Action (Transition from Awaiting Docs to Processing)
  {
    const req = {
      user: op1,
      params: { id: order4._id },
      body: {
        documentUrl: 'https://scrap-market-place.s3.us-east-1.amazonaws.com/certifications/manifest-4415.pdf',
        docType: 'compliance',
      },
    };
    const res = createMockRes();
    await uploadOrderDocument(req, res, () => {});
    assert(
      res.statusCode === 200 && res.body?.order?.status === 'Processing' && res.body?.order?.uploadedDocUrl,
      'Upload Action: Attaching document transitions order from "Awaiting Docs" to "Processing"'
    );
  }

  // 7. Multi-Tenant Scoping Security
  {
    const req = { user: op2, query: {} };
    const res = createMockRes();
    await getOrders(req, res, () => {});
    assert(
      res.statusCode === 200 && res.body?.orders?.length === 0,
      'Scoping: Operator 2 sees 0 orders (cannot view Operator 1 orders)'
    );
  }

  // 8. RBAC: Vendor Role Blocked
  {
    const req = { user: vendorUser };
    const res = createMockRes();
    let nextCalled = false;
    const operatorOnly = authorize('operator');
    operatorOnly(req, res, () => {
      nextCalled = true;
    });
    assert(
      !nextCalled && res.statusCode === 403,
      'RBAC: Non-operator user attempting to access orders is rejected with 403 Forbidden'
    );
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('====================================================\n');

  process.exit(failedCount > 0 ? 1 : 0);
};

runOrderTests();


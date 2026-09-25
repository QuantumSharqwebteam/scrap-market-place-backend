import jwt from 'jsonwebtoken';
import {
  createVendor,
  getVendors,
  getVendorById,
  deleteVendor,
  bulkDeleteVendors,
  updateVendor,
} from './src/controllers/vendorController.js';
import { protect, authorize } from './src/middleware/authMiddleware.js';
import Vendor from './src/models/Vendor.js';
import User from './src/models/User.js';

process.env.JWT_SECRET = 'test_jwt_secret_marketplace_2026';
process.env.JWT_EXPIRES_IN = '1h';

// Mock response creator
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

// In-Memory Database Stores
const mockUsers = [];
const mockVendors = [];

const createQuery = (execFn) => {
  const promise = Promise.resolve().then(execFn);
  promise.select = () => Promise.resolve().then(execFn);
  promise.sort = () => Promise.resolve().then(execFn);
  return promise;
};

// Mock User Model
User.findById = (id) => {
  return createQuery(() => {
    const u = mockUsers.find((user) => String(user._id) === String(id));
    return u || null;
  });
};

// Mock Vendor Model
Vendor.create = async (doc) => {
  const newVendor = {
    _id: `vnd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...doc,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  mockVendors.push(newVendor);
  return newVendor;
};

Vendor.find = (query = {}) => {
  return createQuery(() => {
    return mockVendors.filter((v) => {
      if (query.addedBy && String(v.addedBy) !== String(query.addedBy)) {
        return false;
      }
      if (query.status && v.status !== query.status) {
        return false;
      }
      if (query.complianceStatus && v.complianceStatus !== query.complianceStatus) {
        return false;
      }
      return true;
    });
  });
};

Vendor.findById = (id) => {
  return createQuery(() => {
    const v = mockVendors.find((vendor) => String(vendor._id) === String(id));
    return v || null;
  });
};

Vendor.findByIdAndDelete = async (id) => {
  const idx = mockVendors.findIndex((vendor) => String(vendor._id) === String(id));
  if (idx !== -1) {
    const removed = mockVendors.splice(idx, 1)[0];
    return removed;
  }
  return null;
};

Vendor.deleteMany = async (filter) => {
  let count = 0;
  if (filter._id?.$in && filter.addedBy) {
    const ids = filter._id.$in.map(String);
    const opId = String(filter.addedBy);
    for (let i = mockVendors.length - 1; i >= 0; i--) {
      if (ids.includes(String(mockVendors[i]._id)) && String(mockVendors[i].addedBy) === opId) {
        mockVendors.splice(i, 1);
        count++;
      }
    }
  }
  return { deletedCount: count };
};

Vendor.findByIdAndUpdate = async (id, update) => {
  const v = mockVendors.find((vendor) => String(vendor._id) === String(id));
  if (v) {
    Object.assign(v, update, { updatedAt: new Date() });
    return v;
  }
  return null;
};

async function runVendorTests() {
  console.log('====================================================');
  console.log('🧪 Starting Vendors Management & RBAC Scoping Tests');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  const test = (name, condition, details = '') => {
    if (condition) {
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${name} - Details: ${details}`);
      failed++;
    }
  };

  // Setup 2 mock operators and 1 mock vendor user
  const op1 = { _id: 'usr_op_1', email: 'op1@leadtrack.com', role: 'operator' };
  const op2 = { _id: 'usr_op_2', email: 'op2@leadtrack.com', role: 'operator' };
  const vendorUser = { _id: 'usr_ven_1', email: 'supplier@metals.com', role: 'vendor' };
  mockUsers.push(op1, op2, vendorUser);

  const tokenOp1 = jwt.sign({ id: op1._id, role: op1.role }, process.env.JWT_SECRET);
  const tokenOp2 = jwt.sign({ id: op2._id, role: op2.role }, process.env.JWT_SECRET);
  const tokenVendorUser = jwt.sign({ id: vendorUser._id, role: vendorUser.role }, process.env.JWT_SECRET);

  // Helper to run middleware pipeline
  const runRoute = async (req, handler, allowedRole = 'operator') => {
    const res = createMockRes();
    let authed = false;
    let authorized = false;

    await protect(req, res, () => {
      authed = true;
    });

    if (!authed) return res;

    const authz = authorize(allowedRole);
    authz(req, res, () => {
      authorized = true;
    });

    if (!authorized) return res;

    await handler(req, res, () => {});
    return res;
  };

  // --- 1. Unauthorized Access without Token ---
  {
    const req = { headers: {}, body: {} };
    const res = await runRoute(req, createVendor);
    test('Route Guard: Request without token rejected with 401', res.statusCode === 401, JSON.stringify(res.body));
  }

  // --- 2. Forbidden Access with Vendor Role ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenVendorUser}` },
      body: {},
    };
    const res = await runRoute(req, createVendor);
    test('RBAC: Non-operator user rejected with 403 Forbidden', res.statusCode === 403 && res.body?.message?.includes('Forbidden'), JSON.stringify(res.body));
  }

  // --- 3. Invalid status or complianceStatus on Creation ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      body: {
        vendorName: 'Bad Vendor Inc.',
        status: 'invalid_status',
        location: 'Detroit, MI',
        lastAudit: '2026-03-15',
        complianceStatus: 'compliant',
        complianceLabel: 'ISO 14001',
        primaryMaterial: 'Lead-Acid',
        volumeTons: 120,
      },
    };
    const res = await runRoute(req, createVendor);
    test(
      'Validation: Invalid status enum rejected with 400',
      res.statusCode === 400 && res.body?.message?.includes('Invalid status'),
      JSON.stringify(res.body)
    );
  }

  // --- 4. Successful Vendor Creation by Operator 1 ---
  let op1VendorId = null;
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      body: {
        vendorName: 'Titan Recovery Ltd.',
        status: 'active',
        location: 'Detroit, MI',
        lastAudit: '2026-02-10',
        complianceStatus: 'compliant',
        complianceLabel: 'ISO 14001',
        primaryMaterial: 'Lead-Acid',
        volumeTons: 1450,
      },
    };
    const res = await runRoute(req, createVendor);
    op1VendorId = res.body?.data?._id;
    test(
      'Create: Operator 1 creates vendor successfully with addedBy scoped to Operator 1 ID',
      res.statusCode === 201 &&
        res.body?.success === true &&
        res.body?.data?.vendorName === 'Titan Recovery Ltd.' &&
        String(res.body?.data?.addedBy) === 'usr_op_1',
      JSON.stringify(res.body)
    );
  }

  // --- 5. Operator 1 Lists Vendors -> Sees Operator 1's Vendor ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      query: {},
    };
    const res = await runRoute(req, getVendors);
    test(
      'List: Operator 1 sees their own vendor in the list',
      res.statusCode === 200 &&
        res.body?.count === 1 &&
        res.body?.data?.[0]?.vendorName === 'Titan Recovery Ltd.',
      JSON.stringify(res.body)
    );
  }

  // --- 6. Operator 2 Lists Vendors -> Sees Empty Array (Scoping Isolation) ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      query: {},
    };
    const res = await runRoute(req, getVendors);
    test(
      'Scoping Isolation: Operator 2 CANNOT see Operator 1 vendors (sees 0 vendors)',
      res.statusCode === 200 && res.body?.count === 0 && res.body?.data?.length === 0,
      JSON.stringify(res.body)
    );
  }

  // --- 7. Operator 2 Creates Their Own Vendor ---
  let op2VendorId = null;
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      body: {
        vendorName: 'EcoLead Solutions',
        status: 'pending',
        location: 'Chicago, IL',
        lastAudit: '2026-01-20',
        complianceStatus: 'pending',
        complianceLabel: 'R2v3',
        primaryMaterial: 'UPS Batteries',
        volumeTons: 680,
      },
    };
    const res = await runRoute(req, createVendor);
    op2VendorId = res.body?.data?._id;
    test(
      'Create: Operator 2 creates their own vendor successfully',
      res.statusCode === 201 && String(res.body?.data?.addedBy) === 'usr_op_2',
      JSON.stringify(res.body)
    );
  }

  // --- 8. Operator 2 Lists Vendors -> Sees Only Operator 2's Vendor ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      query: {},
    };
    const res = await runRoute(req, getVendors);
    test(
      'Scoping: Operator 2 sees only their own vendor',
      res.statusCode === 200 &&
        res.body?.count === 1 &&
        res.body?.data?.[0]?.vendorName === 'EcoLead Solutions',
      JSON.stringify(res.body)
    );
  }

  // --- 9. Operator 2 Tries to Delete Operator 1's Vendor -> 403 Forbidden ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      params: { id: op1VendorId },
    };
    const res = await runRoute(req, deleteVendor);
    test(
      'Security / Scoping: Operator 2 blocked (403) from deleting Operator 1 vendor',
      res.statusCode === 403 && res.body?.message?.includes('Forbidden'),
      JSON.stringify(res.body)
    );
  }

  // --- 10. Operator 1 Deletes Their Own Vendor -> 200 OK ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      params: { id: op1VendorId },
    };
    const res = await runRoute(req, deleteVendor);
    test(
      'Delete: Operator 1 deletes their own vendor successfully',
      res.statusCode === 200 && res.body?.success === true,
      JSON.stringify(res.body)
    );
  }

  // --- 11. Delete Nonexistent Vendor -> 404 Not Found ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      params: { id: 'nonexistent_vnd_999' },
    };
    const res = await runRoute(req, deleteVendor);
    test('Delete: Nonexistent vendor ID returns 404 Not Found', res.statusCode === 404, JSON.stringify(res.body));
  }

  // --- 12. Bulk Delete by Operator 2 ---
  {
    // Create another vendor for op2
    const v3 = await Vendor.create({
      vendorName: 'Global Metals Corp.',
      status: 'active',
      location: 'Cleveland, OH',
      lastAudit: new Date(),
      complianceStatus: 'compliant',
      complianceLabel: 'ISO 9001',
      primaryMaterial: 'Industrial Lead',
      volumeTons: 900,
      addedBy: 'usr_op_2',
    });

    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      body: { ids: [op2VendorId, v3._id] },
    };
    const res = await runRoute(req, bulkDeleteVendors);
    test(
      'Bulk Delete: Operator 2 deletes multiple owned vendors in one request',
      res.statusCode === 200 && res.body?.deletedCount === 2,
      JSON.stringify(res.body)
    );
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('\n✨ All Vendors API & Scoping tests passed!\n');
    process.exit(0);
  }
}

runVendorTests();

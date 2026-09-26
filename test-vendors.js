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

User.findByIdAndUpdate = async (id, update) => {
  const u = mockUsers.find((user) => String(user._id) === String(id));
  if (u) {
    Object.assign(u, update);
    return u;
  }
  return null;
};


// Mock Vendor Model
Vendor.create = async (doc) => {
  const newVendor = {
    _id: `vnd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...doc,
    vendorName: doc.companyName || doc.vendorName,
    companyName: doc.companyName || doc.vendorName,
    location: doc.hqLocation || doc.location,
    hqLocation: doc.hqLocation || doc.location,
    primaryMaterial: doc.materialType || doc.primaryMaterial,
    materialType: doc.materialType || doc.primaryMaterial,
    volumeTons: doc.monthlyCapacity || doc.volumeTons,
    monthlyCapacity: doc.monthlyCapacity || doc.volumeTons,
    hasCertificationDocument: Boolean(doc.certificationPdfUrl),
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

Vendor.findOne = (query) => {
  return createQuery(() => {
    return mockVendors[0] || null;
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
  console.log('🧪 Starting 4-Section Vendor Registration & Scoping Tests');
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

  // --- 1. Missing Required Fields in Registration ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      body: {
        companyName: 'Titan Recovery Ltd.',
        // missing licenseNumber
        hqLocation: 'Detroit, MI',
        materialType: 'Lead-Acid Batteries',
        monthlyCapacity: 1450,
        leadManagerName: 'John Doe',
        secureEmail: 'john@titan.com',
      },
    };
    const res = await runRoute(req, createVendor);
    test('Validation: Missing licenseNumber rejected with 400', res.statusCode === 400 && res.body?.message?.includes('license number'), JSON.stringify(res.body));
  }

  // --- 2. Invalid Email Format ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      body: {
        companyName: 'Titan Recovery Ltd.',
        licenseNumber: 'IL-9875543210',
        hqLocation: 'Detroit, MI',
        materialType: 'Lead-Acid Batteries',
        monthlyCapacity: 1450,
        leadManagerName: 'John Doe',
        secureEmail: 'invalid-email',
      },
    };
    const res = await runRoute(req, createVendor);
    test('Validation: Invalid email format rejected with 400', res.statusCode === 400 && res.body?.message?.includes('valid secure email'), JSON.stringify(res.body));
  }

  // --- 3. Successful 4-Section Vendor Registration without PDF (Optional) ---
  let op1VendorId = null;
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      body: {
        companyName: 'Titan Recovery Ltd.',
        licenseNumber: 'IL-9875543210',
        hqLocation: 'Detroit, MI',
        materialType: 'Lead-Acid Batteries',
        monthlyCapacity: 1450,
        complianceCertifications: ['ISO 14001', 'R2v3'],
        complianceStatus: 'compliant',
        leadManagerName: 'Arthur Pendelton',
        secureEmail: 'arthur@titan-recovery.com',
        // No PDF attached -> should succeed and set hasCertificationDocument: false
      },
    };
    const res = await runRoute(req, createVendor);
    op1VendorId = res.body?.data?._id;
    test(
      'Create: 4-Section Registration succeeds without PDF and sets hasCertificationDocument: false',
      res.statusCode === 201 &&
        res.body?.data?.companyName === 'Titan Recovery Ltd.' &&
        res.body?.data?.licenseNumber === 'IL-9875543210' &&
        res.body?.data?.hasCertificationDocument === false &&
        String(res.body?.data?.addedBy) === 'usr_op_1',
      JSON.stringify(res.body)
    );
  }

  // --- 4. Scoping: Operator 2 cannot see Operator 1's vendor ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp2}` },
      query: {},
    };
    const res = await runRoute(req, getVendors);
    test('Scoping: Operator 2 sees empty list (cannot see Operator 1 vendor)', res.statusCode === 200 && res.body?.data?.length === 0);
  }

  // --- 5. Update Vendor: Later attach PDF URL ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenOp1}` },
      params: { id: op1VendorId },
      body: {
        certificationPdfUrl: 'https://s3.amazonaws.com/market-bucket/certifications/titan-iso14001.pdf',
      },
    };
    const res = await runRoute(req, updateVendor);
    test(
      'Update: Attaching certificationPdfUrl updates record and sets hasCertificationDocument: true',
      res.statusCode === 200 &&
        res.body?.data?.hasCertificationDocument === true &&
        res.body?.data?.certificationPdfUrl.includes('titan-iso14001.pdf'),
      JSON.stringify(res.body)
    );
  }

  // --- 6. RBAC: Vendor role blocked from accessing Operator Vendors API ---
  {
    const req = {
      headers: { authorization: `Bearer ${tokenVendorUser}` },
      query: {},
    };
    const res = await runRoute(req, getVendors);
    test('RBAC: Non-operator user blocked with 403', res.statusCode === 403, JSON.stringify({ statusCode: res.statusCode, body: res.body }));
  }


  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('\n✨ All Vendor Registration & Scoping tests passed!\n');
    process.exit(0);
  }
}

runVendorTests();

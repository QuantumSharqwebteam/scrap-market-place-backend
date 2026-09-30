import { createRequire } from 'module';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './src/models/User.js';
import Vendor from './src/models/Vendor.js';
import OperatorSettings from './src/models/OperatorSettings.js';
import ListingOption from './src/models/ListingOption.js';
import {
  getSettings,
  updateSettings,
  regenerateErpKey,
  setup2FA,
  verify2FA,
  disable2FA,
  changePassword,
  updateSecurityQuestions,
  addWhitelistVendor,
  removeWhitelistVendor,
  addMember,
  updateMemberPermissions,
  revokeMemberAccess,
  restoreMemberAccess,
} from './src/controllers/settingsController.js';
import { protect } from './src/middleware/authMiddleware.js';
import jwt from 'jsonwebtoken';
import { createOrder } from './src/controllers/orderController.js';
import { encrypt, decrypt, maskApiKey } from './src/utils/cryptoUtils.js';

const require = createRequire(import.meta.url);
const { generateSync, generateSecret } = require('otplib');

process.env.JWT_SECRET = 'test_jwt_secret_marketplace_2026';
process.env.NODE_ENV = 'test';

// In-Memory Database Stores for Isolation
let memoryUsers = [];
let memoryVendors = [];
let memorySettings = [];
let memoryOrders = [];

// Helper Mock Response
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

// Setup Mock Mongoose Methods
User.findById = (id) => {
  const u = memoryUsers.find((user) => user._id.toString() === id.toString());
  if (!u) {
    return {
      select: () => Promise.resolve(null),
      then: (fn) => Promise.resolve(null).then(fn),
    };
  }
  const obj = {
    ...u,
    comparePassword: async (p) => await bcrypt.compare(p, u.password),
    save: async function () {
      const idx = memoryUsers.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memoryUsers[idx] = { ...this };
      return this;
    },
    toSafeObject: () => ({
      id: u._id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      jobTitle: u.jobTitle,
    }),
  };

  const chain = {
    select: (fields) => Promise.resolve(obj),
    then: (fn) => Promise.resolve(obj).then(fn),
  };
  return chain;
};

const matchesUserQuery = (u, query = {}) => {
  if (query._id && u._id.toString() !== query._id.toString()) return false;
  if (query.role && u.role !== query.role) return false;
  if (query.email && u.email !== query.email) return false;
  if (query.employeeId && u.employeeId !== query.employeeId) return false;
  if (query.organizationOwner && u.organizationOwner?.toString() !== query.organizationOwner.toString()) return false;
  if (query.$or && !query.$or.some((cond) => matchesUserQuery(u, cond))) return false;
  return true;
};

User.findOne = (query = {}) => {
  const u = memoryUsers.find((user) => matchesUserQuery(user, query));
  if (u && !u.save) {
    u.save = async function () {
      return this;
    };
  }
  return Promise.resolve(u || null);
};

User.create = async (data) => {
  const created = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...data };
  memoryUsers.push(created);
  return created;
};

User.find = (query = {}) => {
  let list = memoryUsers.filter((u) => matchesUserQuery(u, query));
  // Never expose password hashes, even from the mock
  const result = list.map(({ password, ...safe }) => safe);
  return {
    select: () => Promise.resolve(result),
    limit: (n) => Promise.resolve(result.slice(0, n)),
    then: (fn) => Promise.resolve(result).then(fn),
  };
};

Vendor.find = (query = {}) => {
  let list = [...memoryVendors];
  if (query.addedBy) list = list.filter((v) => v.addedBy.toString() === query.addedBy.toString());
  return {
    select: () => Promise.resolve(list),
    limit: (n) => Promise.resolve(list.slice(0, n)),
    then: (fn) => Promise.resolve(list).then(fn),
  };
};

Vendor.findOne = (query = {}) => {
  const v = memoryVendors.find((item) => {
    if (query._id && item._id.toString() !== query._id.toString()) return false;
    if (query.addedBy && item.addedBy.toString() !== query.addedBy.toString()) return false;
    return true;
  });
  return Promise.resolve(v || null);
};

const makePopulateChain = (obj) => ({
  populate: () => makePopulateChain(obj),
  lean: () => Promise.resolve(obj),
  then: (fn) => Promise.resolve(obj).then(fn),
});

OperatorSettings.findOne = (query = {}) => {
  const s = memorySettings.find((item) => {
    if (query.operator && item.operator.toString() !== query.operator.toString()) return false;
    if (query._id && item._id.toString() !== query._id.toString()) return false;
    return true;
  });

  if (!s) {
    return makePopulateChain(null);
  }

  const populated = {
    ...s,
    approvalWorkflows: {
      ...s.approvalWorkflows,
      approvers: (s.approvalWorkflows?.approvers || []).map((app) => {
        const uId = app.user?._id || app.user || app.userId;
        return {
          ...app,
          user: memoryUsers.find((u) => u._id.toString() === uId?.toString()) || null,
        };
      }),
    },
    vendorWhitelisting: (s.vendorWhitelisting || []).map((item) => {
      const vId = item.vendor?._id || item.vendor || item.vendorId;
      return {
        ...item,
        vendor: memoryVendors.find((v) => v._id.toString() === vId?.toString()) || null,
      };
    }),
    save: async function () {
      const idx = memorySettings.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memorySettings[idx] = { ...this };
      return this;
    },
  };

  return makePopulateChain(populated);
};

OperatorSettings.findById = (id) => {
  return OperatorSettings.findOne({ _id: id });
};

OperatorSettings.create = async (data) => {
  const newSetting = {
    _id: new mongoose.Types.ObjectId(),
    // Mirror mongoose nested-path initialisation (empty values, no hardcoded defaults)
    procurementProfile: {},
    approvalWorkflows: { approvers: [] },
    materialPreferences: {},
    priceFixing: {},
    logisticsPartners: [],
    vendorWhitelisting: [],
    rbac: { roles: [], modules: [] },
    ...data,
    save: async function () {
      const idx = memorySettings.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memorySettings[idx] = { ...this };
      return this;
    },
  };
  memorySettings.push(newSetting);
  return newSetting;
};

// Dropdown options stored in the database
const memoryOptions = [
  { category: 'payment_terms', value: 'Net 30', label: 'Net 30', isActive: true, sortOrder: 1 },
  { category: 'payment_terms', value: 'Net 45', label: 'Net 45', isActive: true, sortOrder: 2 },
  { category: 'billing_currency', value: 'USD', label: 'USD - United States Dollar', isActive: true, sortOrder: 1 },
  { category: 'rbac_role', value: 'vendor', label: 'Vendor', isActive: true, sortOrder: 1 },
  { category: 'rbac_role', value: 'director', label: 'Director', isActive: true, sortOrder: 2 },
  { category: 'rbac_module', value: 'weighbridge_ops', label: 'Weighbridge Operations', isActive: true, sortOrder: 1 },
  { category: 'rbac_module', value: 'inventory', label: 'Inventory Management', isActive: true, sortOrder: 2 },
];
ListingOption.find = (query = {}) => {
  const categories = query.category?.$in || [];
  const list = memoryOptions.filter((o) => categories.includes(o.category) && o.isActive);
  return {
    sort: () => Promise.resolve(list),
    then: (fn) => Promise.resolve(list).then(fn),
  };
};

// Order Create & FindOne Mock
import Order from './src/models/Order.js';

// Minimal aggregate mock for compliance score ($match operator/vendor/status + $group)
Order.aggregate = async (pipeline) => {
  const match = pipeline[0].$match;
  const vendorIds = match.vendor.$in.map(String);
  const groups = {};
  memoryOrders
    .filter(
      (o) =>
        String(o.operator) === String(match.operator) &&
        vendorIds.includes(String(o.vendor)) &&
        o.status !== 'Cancelled'
    )
    .forEach((o) => {
      const key = String(o.vendor);
      groups[key] = groups[key] || { _id: o.vendor, total: 0, fulfilled: 0 };
      groups[key].total += 1;
      if (['Delivered', 'Completed'].includes(o.status)) groups[key].fulfilled += 1;
    });
  return Object.values(groups);
};
Order.findOne = () => ({
  sort: () => Promise.resolve(null),
  then: (fn) => Promise.resolve(null).then(fn),
});

Order.findById = (id) => {
  const o = memoryOrders.find((x) => x._id.toString() === id.toString());
  const populated = o
    ? {
        ...o,
        vendor: memoryVendors.find((v) => v._id.toString() === (o.vendor?._id || o.vendor)?.toString()),
      }
    : null;
  return makePopulateChain(populated);
};

Order.create = async (data) => {
  const newOrder = {
    _id: new mongoose.Types.ObjectId(),
    orderId: data.orderId || '#ORD-' + Math.floor(1000 + Math.random() * 9000),
    ...data,
  };
  memoryOrders.push(newOrder);
  return newOrder;
};

// ----------------------------------------------------
// TEST RUNNER
// ----------------------------------------------------
async function runSettingsTests() {
  console.log('\n====================================================');
  console.log('🧪 Starting Operator Settings & 2FA Test Suite');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  const assert = (condition, testName) => {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      failed++;
    }
  };

  // 1. Seed Mock Data
  const operator1Id = new mongoose.Types.ObjectId();
  const operator2Id = new mongoose.Types.ObjectId();
  const approverUserId = new mongoose.Types.ObjectId();

  const hashedPw = await bcrypt.hash('Password123!', 10);

  memoryUsers = [
    {
      _id: operator1Id,
      fullName: 'Marcus Thorne',
      jobTitle: 'Senior Procurement Manager',
      email: 'marcus@apex-recycling.com',
      password: hashedPw,
      role: 'operator',
      twoFactorEnabled: false,
      twoFactorSecret: '',
      twoFactorTempSecret: '',
      securityQuestions: [],
    },
    {
      _id: operator2Id,
      fullName: 'Operator Two',
      jobTitle: 'Plant Operator',
      email: 'operator2@test.com',
      password: hashedPw,
      role: 'operator',
      twoFactorEnabled: false,
    },
    {
      _id: approverUserId,
      fullName: 'J. Peterson',
      jobTitle: 'VP Operations',
      email: 'j.peterson@apex-recycling.com',
      password: hashedPw,
      role: 'operator',
      organizationOwner: operator1Id,
    },
  ];

  const vendor1Id = new mongoose.Types.ObjectId();
  const vendor2Id = new mongoose.Types.ObjectId();

  memoryVendors = [
    {
      _id: vendor1Id,
      companyName: 'Titanium Ore Corp',
      vendorName: 'Titanium Ore Corp',
      licenseNumber: 'LIC-TI-9912',
      complianceLabel: 'ISO 14001',
      complianceStatus: 'compliant',
      addedBy: operator1Id,
    },
    {
      _id: vendor2Id,
      companyName: 'Recycle-X Logistics',
      vendorName: 'Recycle-X Logistics',
      licenseNumber: 'LIC-RX-4481',
      complianceLabel: 'ISO 9001',
      complianceStatus: 'compliant',
      addedBy: operator1Id,
    },
  ];

  // TEST 1: GET /api/settings with no saved record returns an empty state (no hardcoded defaults)
  {
    const req = { user: memoryUsers[0] };
    const res = createMockRes();
    await getSettings(req, res, (err) => err && console.error('Error in getSettings Test 1:', err));

    assert(res.statusCode === 200, 'Get Settings: Returns 200 OK');
    assert(res.body.configured === false, 'Get Settings: Reports not configured when nothing is saved');
    assert(memorySettings.length === 0, 'Get Settings: GET does not create or seed a settings record');
    assert(
      res.body.settings.procurementProfile.facilityName === '' &&
        res.body.settings.priceFixing.baseMaterialRate === null &&
        res.body.settings.erpIntegration.apiKeyMasked === '',
      'Get Settings: Empty values returned instead of hardcoded defaults'
    );
    assert(
      res.body.options.paymentTerms.length === 2 && res.body.options.billingCurrencies.length === 1,
      'Get Settings: Dropdown options loaded from the database'
    );
    assert(
      res.body.accountDetails.fullName === 'Marcus Thorne',
      'Get Settings: Account details read directly from logged-in user'
    );

    const accountIds = res.body.accounts.map((acc) => acc._id.toString());
    assert(
      accountIds.length === 2 &&
        accountIds.includes(operator1Id.toString()) &&
        accountIds.includes(approverUserId.toString()),
      'Accounts: Lists the operator and their team members'
    );
    assert(
      !accountIds.includes(operator2Id.toString()) &&
        !res.body.availableUsers.some((u) => u._id.toString() === operator2Id.toString()),
      'Scoping: Accounts / approver candidates never include users from another organization'
    );
    assert(
      res.body.accounts.every((acc) => ['active', 'offline'].includes(acc.status)),
      'Accounts: Each account has an active/offline status'
    );
  }

  // TEST 2: Validation - Negative numbers and out-of-bound percentages rejected with 400
  {
    const req = {
      user: memoryUsers[0],
      body: {
        procurementProfile: { procurementLimit: -500 },
      },
    };
    const res = createMockRes();
    await updateSettings(req, res, () => {});

    assert(res.statusCode === 400, 'Validation: Negative procurement limit rejected with 400');
  }

  {
    const req = {
      user: memoryUsers[0],
      body: {
        materialPreferences: { minimumPurity: 150 }, // > 100%
      },
    };
    const res = createMockRes();
    await updateSettings(req, res, () => {});

    assert(res.statusCode === 400, 'Validation: Purity > 100% rejected with 400');
  }

  // TEST 3: Validation - Non-existent approver user rejected with 400
  {
    const req = {
      user: memoryUsers[0],
      body: {
        approvalWorkflows: {
          approvers: [{ userId: new mongoose.Types.ObjectId() }], // Random uncreated ID
        },
      },
    };
    const res = createMockRes();
    await updateSettings(req, res, () => {});

    assert(res.statusCode === 400, 'Validation: Non-existent approver user ID rejected with 400');
  }

  // TEST 4: Valid Update - Updates Procurement, Preferences, and Price Fixing
  {
    const req = {
      user: memoryUsers[0],
      body: {
        procurementProfile: {
          facilityName: 'Apex West Coast Advanced Smelter',
          procurementLimit: '$ 300,000.00',
          defaultPaymentTerms: 'Net 45',
          billingCurrency: 'USD',
        },
        priceFixing: {
          baseMaterialRate: 520.5,
          marketAdjustment: 18.5,
          manualPriceOverride: true,
        },
      },
    };
    const res = createMockRes();
    await updateSettings(req, res, () => {});

    assert(res.statusCode === 200, 'Update Settings: Successfully saved 200 OK');
    assert(
      res.body.settings.procurementProfile.facilityName === 'Apex West Coast Advanced Smelter',
      'Update Settings: Facility name successfully updated'
    );
    assert(
      res.body.settings.priceFixing.baseMaterialRate === 520.5,
      'Update Settings: Base material rate successfully updated'
    );
    assert(
      res.body.settings.procurementProfile.procurementLimit === 300000,
      'Update Settings: Formatted currency input ("$ 300,000.00") parsed to a number'
    );
  }

  // TEST 4b: Dropdown values must exist in the database options
  {
    const req = {
      user: memoryUsers[0],
      body: { procurementProfile: { defaultPaymentTerms: 'Net 999' } },
    };
    const res = createMockRes();
    await updateSettings(req, res, () => {});
    assert(res.statusCode === 400, 'Validation: Payment terms not in the database options rejected with 400');
  }

  // TEST 4c: RBAC matrix - custom role added, grants saved, unknown roles/modules ignored
  {
    memorySettings[0].rbac = {
      roles: [{ key: 'admin', label: 'Admin' }],
      modules: [{ key: 'inventory', label: 'Inventory', grants: ['admin'] }],
    };
    const req = {
      user: memoryUsers[0],
      body: {
        rbac: {
          roles: [{ key: 'admin', label: 'Admin' }, { label: 'Quality Lead' }],
          modules: [
            { key: 'inventory', grants: ['admin', 'quality_lead', 'ghost_role'] },
            { key: 'not_a_module', grants: ['admin'] },
          ],
        },
      },
    };
    const res = createMockRes();
    await updateSettings(req, res, (err) => err && console.error('Error in RBAC Test:', err));

    assert(res.statusCode === 200, 'RBAC: Matrix update saved with 200 OK');
    const rbac = res.body.settings.rbac;
    assert(rbac.roles.some((r) => r.key === 'quality_lead'), 'RBAC: Custom role added with generated key');
    assert(
      rbac.modules.length === 1 && rbac.modules[0].grants.join(',') === 'admin,quality_lead',
      'RBAC: Grants saved; unknown roles and unknown modules ignored'
    );

    const dupReq = { user: memoryUsers[0], body: { rbac: { roles: [{ label: 'Admin' }, { label: 'admin' }] } } };
    const dupRes = createMockRes();
    await updateSettings(dupReq, dupRes, () => {});
    assert(dupRes.statusCode === 400, 'RBAC: Duplicate role names rejected with 400');
  }

  // TEST 5: ERP API Key Regeneration (Full key returned ONLY once)
  let generatedKey = '';
  {
    const req = { user: memoryUsers[0] };
    const res = createMockRes();
    await regenerateErpKey(req, res, () => {});

    assert(res.statusCode === 200, 'ERP Key Regeneration: Returns 200 OK');
    assert(
      res.body.apiKey && res.body.apiKey.startsWith('lt_live_'),
      'ERP Key Regeneration: Full key returned on generation'
    );
    assert(
      res.body.apiKeyMasked.endsWith(res.body.apiKey.slice(-4).toUpperCase()),
      'ERP Key Regeneration: Masked key matches suffix'
    );
    generatedKey = res.body.apiKey;

    // Follow-up GET: Confirm full key is NEVER returned in GET
    const getRes = createMockRes();
    await getSettings(req, getRes, (err) => {
      if (err) console.error('Error in getSettings Test 5:', err);
    });
    assert(
      getRes.body && !getRes.body.settings.erpIntegration.apiKey && getRes.body.settings.erpIntegration.apiKeyMasked,
      'Security: GET request does NOT expose plaintext ERP API key'
    );
  }

  // TEST 6: TOTP 2FA Full Lifecycle (Setup -> Invalid Code Fail -> Valid Code Enable -> Disable)
  let activeSecret = '';
  {
    // A. Setup
    const setupReq = { user: memoryUsers[0] };
    const setupRes = createMockRes();
    await setup2FA(setupReq, setupRes, () => {});

    assert(setupRes.statusCode === 200, '2FA Setup: Returns 200 OK with QR Code');
    assert(setupRes.body.qrCodeDataUrl.startsWith('data:image/png;base64,'), '2FA Setup: Generated valid QR Code data URL');
    assert(setupRes.body.manualSecret.length > 10, '2FA Setup: Returned valid manual secret');
    activeSecret = setupRes.body.manualSecret;

    // Confirm not enabled yet
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Setup: 2FA is NOT enabled until verified');

    // B. Invalid Code
    const badVerifyReq = {
      user: memoryUsers[0],
      body: { code: '000000' },
    };
    const badVerifyRes = createMockRes();
    await verify2FA(badVerifyReq, badVerifyRes, () => {});
    assert(badVerifyRes.statusCode === 400, '2FA Verify: Invalid 6-digit code rejected with 400');
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Verify: 2FA remains disabled after bad code');

    // C. Valid Code
    const validCode = generateSync({ secret: activeSecret });
    const goodVerifyReq = {
      user: memoryUsers[0],
      body: { code: validCode },
    };
    const goodVerifyRes = createMockRes();
    await verify2FA(goodVerifyReq, goodVerifyRes, () => {});
    assert(goodVerifyRes.statusCode === 200, '2FA Verify: Valid 6-digit code activates 2FA with 200 OK');
    assert(memoryUsers[0].twoFactorEnabled === true, '2FA Verify: user.twoFactorEnabled is now true in DB');

    // D. Disable 2FA requires valid code
    const disableCode = generateSync({ secret: activeSecret });
    const disableReq = {
      user: memoryUsers[0],
      body: { code: disableCode },
    };
    const disableRes = createMockRes();
    await disable2FA(disableReq, disableRes, () => {});
    assert(disableRes.statusCode === 200, '2FA Disable: Valid TOTP code successfully disables 2FA');
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Disable: user.twoFactorEnabled is now false');
  }

  // TEST 7: High Value Transaction (> $10,000) 2FA Enforcement
  {
    // Re-enable 2FA for Marcus
    const newSecret = generateSecret();
    memoryUsers[0].twoFactorSecret = encrypt(newSecret);
    memoryUsers[0].twoFactorEnabled = true;

    // Attempt to create $50,000 order without 2FA code
    const reqNo2FA = {
      user: memoryUsers[0],
      headers: {},
      body: {
        vendorId: vendor1Id,
        commodity: 'Lead Scrap',
        quantity: 20,
        value: 50000,
      },
    };
    const resNo2FA = createMockRes();
    await createOrder(reqNo2FA, resNo2FA, () => {});

    assert(
      resNo2FA.statusCode === 403 && resNo2FA.body.requires2FA === true,
      'High Value Transaction: >$10k order without 2FA code blocked with 403 Forbidden'
    );

    // Provide valid 2FA code in x-2fa-code header
    const validCode = generateSync({ secret: newSecret });
    const reqWith2FA = {
      user: memoryUsers[0],
      headers: { 'x-2fa-code': validCode },
      body: {
        vendorId: vendor1Id,
        commodity: 'Lead Scrap',
        quantity: 20,
        value: 50000,
      },
    };
    const resWith2FA = createMockRes();
    await createOrder(reqWith2FA, resWith2FA, (err) => {
      if (err) console.error('Error in createOrder Test 7:', err);
    });

    if (resWith2FA.statusCode !== 201) {
      console.log('resWith2FA body:', resWith2FA.body, 'statusCode:', resWith2FA.statusCode);
    }

    assert(
      resWith2FA.statusCode === 201,
      'High Value Transaction: >$10k order with valid 2FA code allowed and created with 201'
    );

    // Configure a threshold above the order value -> 2FA no longer required
    const thresholdReq = { user: memoryUsers[0], body: { securityAccess: { twoFactorThreshold: '100,000' } } };
    const thresholdRes = createMockRes();
    await updateSettings(thresholdReq, thresholdRes, () => {});
    assert(
      thresholdRes.body.settings.securityAccess.twoFactorThreshold === 100000,
      '2FA Threshold: Saved from formatted input'
    );

    const belowReq = {
      user: memoryUsers[0],
      headers: {},
      body: { vendorId: vendor1Id, commodity: 'Lead Scrap', quantity: 20, value: 50000 },
    };
    const belowRes = createMockRes();
    await createOrder(belowReq, belowRes, () => {});
    assert(belowRes.statusCode === 201, '2FA Threshold: Order below configured threshold needs no 2FA code');

    const aboveReq = {
      user: memoryUsers[0],
      headers: {},
      body: { vendorId: vendor1Id, commodity: 'Lead Scrap', quantity: 20, value: 150000 },
    };
    const aboveRes = createMockRes();
    await createOrder(aboveReq, aboveRes, () => {});
    assert(
      aboveRes.statusCode === 403 && aboveRes.body.requires2FA === true,
      '2FA Threshold: Order above configured threshold requires 2FA code'
    );
  }

  // TEST 8: Whitelist Vendor Management (Add, Status Change, Remove)
  {
    // Add Vendor 2 as Restricted
    const addReq = {
      user: memoryUsers[0],
      body: { vendorId: vendor2Id, status: 'Restricted' },
    };
    const addRes = createMockRes();
    await addWhitelistVendor(addReq, addRes, () => {});

    assert(addRes.statusCode === 200, 'Whitelist: Vendor added with 200 OK');
    const item = addRes.body.vendorWhitelisting.find((x) => x.vendorId.toString() === vendor2Id.toString());
    assert(item && item.status === 'Restricted', 'Whitelist: Vendor status correctly set to Restricted');

    // Compliance score is calculated from real orders: 1 delivered of 2 non-cancelled = 50%
    memoryOrders.push(
      { _id: new mongoose.Types.ObjectId(), operator: operator1Id, vendor: vendor2Id, status: 'Delivered' },
      { _id: new mongoose.Types.ObjectId(), operator: operator1Id, vendor: vendor2Id, status: 'Processing' },
      { _id: new mongoose.Types.ObjectId(), operator: operator1Id, vendor: vendor2Id, status: 'Cancelled' },
      { _id: new mongoose.Types.ObjectId(), operator: operator2Id, vendor: vendor2Id, status: 'Delivered' }
    );
    const scoreRes = createMockRes();
    await addWhitelistVendor(addReq, scoreRes, () => {});
    const scored = scoreRes.body.vendorWhitelisting.find((x) => x.vendorId.toString() === vendor2Id.toString());
    assert(scored && scored.complianceScore === 50, 'Whitelist: Compliance score calculated from this operator orders (50%)');

    // Remove Vendor 2
    const delReq = {
      user: memoryUsers[0],
      params: { vendorId: vendor2Id },
    };
    const delRes = createMockRes();
    await removeWhitelistVendor(delReq, delRes, (err) => {
      if (err) console.error('Error in removeWhitelistVendor Test 8:', err);
    });

    assert(delRes.statusCode === 200, 'Whitelist: Vendor removed with 200 OK');
    const remaining = delRes.body?.vendorWhitelisting?.find((x) => x.vendorId.toString() === vendor2Id.toString());
    assert(!remaining, 'Whitelist: Vendor no longer present in whitelist');
  }

  // TEST 9: Scoping Security - Operator 2 cannot access Operator 1 Settings
  {
    const reqOp2 = { user: memoryUsers[1] };
    const resOp2 = createMockRes();
    await getSettings(reqOp2, resOp2, () => {});

    assert(resOp2.statusCode === 200, 'Scoping: Operator 2 gets their own scoped settings response');
    assert(
      resOp2.body.configured === false &&
        resOp2.body.settings._id === null &&
        resOp2.body.settings.procurementProfile.facilityName === '',
      'Scoping: Operator 2 does not see Operator 1 settings'
    );
    assert(
      resOp2.body.accounts.length === 1 && resOp2.body.accounts[0]._id.toString() === operator2Id.toString(),
      'Scoping: Operator 2 accounts list contains only their own organization'
    );
  }

  // TEST 10: Change Password
  {
    const badPwReq = {
      user: memoryUsers[0],
      body: {
        currentPassword: 'WrongPassword!',
        newPassword: 'NewPassword123!',
        confirmPassword: 'NewPassword123!',
      },
    };
    const badPwRes = createMockRes();
    await changePassword(badPwReq, badPwRes, () => {});
    assert(badPwRes.statusCode === 400, 'Password Change: Wrong current password rejected with 400');

    const goodPwReq = {
      user: memoryUsers[0],
      body: {
        currentPassword: 'Password123!',
        newPassword: 'NewSecurePassword123!',
        confirmPassword: 'NewSecurePassword123!',
      },
    };
    const goodPwRes = createMockRes();
    await changePassword(goodPwReq, goodPwRes, () => {});
    assert(goodPwRes.statusCode === 200, 'Password Change: Valid password update succeeds with 200 OK');
  }

  // TEST 11: Add New Member - validation, creation, conflicts and ownership
  {
    // memorySettings[0].rbac currently has roles admin + quality_lead and module inventory (from TEST 4c)
    const validBody = {
      fullName: 'Johnathan Miller',
      temporaryPassword: 'EMP-49201',
      email: 'J.Miller@Logistics.com',
      phoneNumber: '+1 (555) 000-0000',
      role: 'quality_lead',
      moduleAccess: { inventory: true },
    };

    const emptyRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: {} }, emptyRes, () => {});
    assert(
      emptyRes.statusCode === 400 &&
        ['fullName', 'temporaryPassword', 'email', 'phoneNumber', 'role'].every((f) => emptyRes.body.errors[f]),
      'Add Member: Empty payload rejected with 400 and per-field errors'
    );

    const badEmailRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: { ...validBody, email: 'not-an-email' } }, badEmailRes, () => {});
    assert(badEmailRes.statusCode === 400 && badEmailRes.body.errors.email, 'Add Member: Invalid email rejected with 400');

    const badRoleRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: { ...validBody, role: 'emperor' } }, badRoleRes, () => {});
    assert(badRoleRes.statusCode === 400 && badRoleRes.body.errors.role, 'Add Member: Role outside RBAC roles rejected');

    const badModuleRes = createMockRes();
    await addMember(
      { user: memoryUsers[0], body: { ...validBody, moduleAccess: ['inventory', 'nuclear_launch'] } },
      badModuleRes,
      () => {}
    );
    assert(badModuleRes.statusCode === 400 && badModuleRes.body.errors.moduleAccess, 'Add Member: Unknown module rejected');

    const weakPwRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: { ...validBody, temporaryPassword: 'short' } }, weakPwRes, () => {});
    assert(weakPwRes.statusCode === 400 && weakPwRes.body.errors.temporaryPassword, 'Add Member: Weak temporary password rejected');

    const okRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: validBody }, okRes, (err) => err && console.error('Add Member error:', err));
    assert(okRes.statusCode === 201, 'Add Member: Valid member created with 201');
    assert(
      okRes.body.member.email === 'j.miller@logistics.com' &&
        okRes.body.member.designationRole === 'quality_lead' &&
        okRes.body.member.moduleAccess.join(',') === 'inventory' &&
        okRes.body.member.jobTitle === 'Quality Lead',
      'Add Member: Email normalised, role label used as job title, module access stored'
    );
    assert(
      !('password' in okRes.body.member) && !('temporaryPassword' in okRes.body.member),
      'Add Member: Response never includes the password'
    );
    const created = memoryUsers.find((u) => u.email === 'j.miller@logistics.com');
    assert(
      created && created.organizationOwner.toString() === operator1Id.toString() && created.role === 'operator',
      'Add Member: Member linked to the operator organization'
    );
    assert(
      okRes.body.accounts.some((acc) => acc.email === 'j.miller@logistics.com'),
      'Add Member: Response includes refreshed accounts list with the new member'
    );

    const dupRes = createMockRes();
    await addMember({ user: memoryUsers[0], body: { ...validBody, email: 'marcus@apex-recycling.com' } }, dupRes, () => {});
    assert(
      dupRes.statusCode === 409 && dupRes.body.message === 'Email is already registered',
      'Add Member: Duplicate email rejected with 409 Conflict'
    );

    const teamMember = memoryUsers.find((u) => u._id.toString() === approverUserId.toString());
    const nonOwnerRes = createMockRes();
    await addMember({ user: teamMember, body: { ...validBody, email: 'other@example.com' } }, nonOwnerRes, () => {});
    assert(nonOwnerRes.statusCode === 403, 'Add Member: Team members (non-owners) cannot add members');
  }

  // TEST 12: Operators without saved RBAC get the default roles/modules stored in the database
  {
    const getRes = createMockRes();
    await getSettings({ user: memoryUsers[1] }, getRes, (err) => err && console.error(err));
    const rbac = getRes.body.settings.rbac;
    assert(
      rbac.roles.map((r) => r.key).join(',') === 'vendor,director' &&
        rbac.modules.map((m) => m.key).join(',') === 'weighbridge_ops,inventory',
      'Default RBAC: Roles and modules loaded from database defaults when none are saved'
    );

    const addRes = createMockRes();
    await addMember(
      {
        user: memoryUsers[1],
        body: {
          fullName: 'Default Role Member',
          temporaryPassword: 'EMP-49201',
          email: 'default.member@example.com',
          phoneNumber: '+1 (555) 000-0001',
          role: 'vendor',
          moduleAccess: { weighbridge_ops: true, inventory: false },
        },
      },
      addRes,
      (err) => err && console.error(err)
    );
    assert(
      addRes.statusCode === 201 && addRes.body.member.moduleAccess.join(',') === 'weighbridge_ops',
      'Default RBAC: Member can be added using a default role and module booleans'
    );
  }

  // TEST 13: Member profile - permissions, revoke / restore, scoping
  {
    const member = memoryUsers.find((u) => u.email === 'j.miller@logistics.com');
    assert(/^EMP-\d{5}$/.test(member.employeeId || ''), 'Member Profile: Employee ID generated on creation');

    const listRes = createMockRes();
    await getSettings({ user: memoryUsers[0] }, listRes, (err) => err && console.error(err));
    const listed = listRes.body.accounts.find((a) => a.email === 'j.miller@logistics.com');
    assert(
      listed && listed.employeeId === member.employeeId && listed.phoneNumber === '+1 (555) 000-0000' &&
        listed.modulePermissions.length === 1 && listed.modulePermissions[0].level === 'full',
      'Member Profile: Accounts include employee ID, phone and module permissions'
    );
    const ownerRow = listRes.body.accounts.find((a) => a._id.toString() === operator1Id.toString());
    assert(ownerRow.isOwner === true && listed.isOwner === false, 'Member Profile: Owner flagged separately from members');

    const permReq = (body, user = memoryUsers[0], id = member._id) => ({ user, params: { id: String(id) }, body });

    const okRes = createMockRes();
    await updateMemberPermissions(permReq({ modulePermissions: { inventory: 'view' } }), okRes, (e) => e && console.error(e));
    assert(
      okRes.statusCode === 200 && okRes.body.member.modulePermissions[0].level === 'view',
      'Permissions: Level updated to view only'
    );

    const noneRes = createMockRes();
    await updateMemberPermissions(permReq({ modulePermissions: { inventory: 'none' } }), noneRes, () => {});
    assert(noneRes.statusCode === 200 && noneRes.body.member.modulePermissions.length === 0, 'Permissions: "none" removes access');

    const badModule = createMockRes();
    await updateMemberPermissions(permReq({ modulePermissions: { reactor: 'full' } }), badModule, () => {});
    assert(badModule.statusCode === 400, 'Permissions: Unknown module rejected');

    const badLevel = createMockRes();
    await updateMemberPermissions(permReq({ modulePermissions: { inventory: 'godmode' } }), badLevel, () => {});
    assert(badLevel.statusCode === 400, 'Permissions: Invalid level rejected');

    const otherOrg = createMockRes();
    await updateMemberPermissions(permReq({ modulePermissions: {} }, memoryUsers[1]), otherOrg, () => {});
    assert(otherOrg.statusCode === 404, 'Scoping: Another operator cannot edit this member (404)');

    const selfRes = createMockRes();
    await revokeMemberAccess(permReq({}, memoryUsers[0], operator1Id), selfRes, () => {});
    assert(selfRes.statusCode === 404, 'Revoke: Owner cannot revoke their own account');

    const revokeRes = createMockRes();
    await revokeMemberAccess(permReq({}), revokeRes, (e) => e && console.error(e));
    assert(
      revokeRes.statusCode === 200 && member.accessRevoked === true &&
        revokeRes.body.accounts.find((a) => a.email === 'j.miller@logistics.com').status === 'revoked',
      'Revoke: Member marked revoked and shown as revoked in accounts'
    );

    // Revoked members are blocked by the auth middleware
    const originalFindById = User.findById;
    User.findById = () => ({ select: () => Promise.resolve(member) });
    const token = jwt.sign({ id: String(member._id) }, process.env.JWT_SECRET);
    const protectRes = createMockRes();
    let nextCalled = false;
    await protect({ headers: { authorization: `Bearer ${token}` } }, protectRes, () => { nextCalled = true; });
    User.findById = originalFindById;
    assert(!nextCalled && protectRes.statusCode === 401, 'Revoke: Revoked member blocked by auth middleware');

    const restoreRes = createMockRes();
    await restoreMemberAccess(permReq({}), restoreRes, () => {});
    assert(restoreRes.statusCode === 200 && member.accessRevoked === false, 'Restore: Member access restored');
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');

  if (failed > 0) process.exit(1);
}

runSettingsTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});

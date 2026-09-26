import { createRequire } from 'module';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './src/models/User.js';
import Vendor from './src/models/Vendor.js';
import OperatorSettings from './src/models/OperatorSettings.js';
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
} from './src/controllers/settingsController.js';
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

User.find = (query = {}) => {
  let list = [...memoryUsers];
  if (query.role) list = list.filter((u) => u.role === query.role);
  const result = list.map((u) => ({
    _id: u._id,
    fullName: u.fullName,
    jobTitle: u.jobTitle,
    email: u.email,
    role: u.role,
  }));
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

// Order Create & FindOne Mock
import Order from './src/models/Order.js';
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

  // TEST 1: GET /api/settings auto-seeds defaults and returns populated data
  {
    const req = { user: memoryUsers[0] };
    const res = createMockRes();
    await getSettings(req, res, () => {});

    assert(res.statusCode === 200, 'Get Settings: Returns 200 OK');
    assert(
      res.body.settings.procurementProfile.facilityName === 'Apex Recycling Plant - West Coast',
      'Get Settings: Default facility name populated'
    );
    assert(
      res.body.settings.priceFixing.baseMaterialRate === 500,
      'Get Settings: Base material rate matches reference ($500.00)'
    );
    assert(
      res.body.settings.erpIntegration.apiKeyMasked.includes('••••'),
      'Get Settings: ERP API Key is masked (dots + last 4 characters)'
    );
    assert(
      res.body.accountDetails.fullName === 'Marcus Thorne',
      'Get Settings: Account details read directly from logged-in user'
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
          procurementLimit: 300000,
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

    assert(resOp2.statusCode === 200, 'Scoping: Operator 2 gets their own scoped settings record');
    assert(
      resOp2.body.settings._id.toString() !== memorySettings[0]._id.toString(),
      'Scoping: Operator 2 settings ID is completely separate from Operator 1'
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

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');

  if (failed > 0) process.exit(1);
}

runSettingsTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { generateSync, generateSecret } from 'otplib';
import User from './src/models/User.js';
import Vendor from './src/models/Vendor.js';
import {
  getVendorSettings,
  updateVendorProfile,
  uploadFacilityImages,
  getVendorCertifications,
  addVendorCertification,
  updateOperationalPreferences,
  updateNotificationPreferences,
  updateAccountDetails,
} from './src/controllers/vendorSettingsController.js';
import {
  login,
  loginVerify2FA,
  changePassword,
  setup2FA,
  verify2FA,
  disable2FA,
} from './src/controllers/authController.js';
import { encrypt, decrypt } from './src/utils/cryptoUtils.js';

process.env.JWT_SECRET = 'test_jwt_secret_vendor_settings_2026';
process.env.NODE_ENV = 'test';
process.env.AWS_REGION = 'us-east-1';
process.env.AWS_BUCKET_NAME = 'scrap-market-place';

let memoryUsers = [];
let memoryVendors = [];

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

// Setup Mock User queries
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
    comparePassword: async function (p) {
      const currentHash = memoryUsers.find((x) => x._id.toString() === this._id.toString())?.password;
      return await bcrypt.compare(p, currentHash);
    },
    save: async function () {
      let pw = this.password;
      if (pw && !pw.startsWith('$2')) {
        pw = await bcrypt.hash(pw, 10);
      }
      this.password = pw;
      const idx = memoryUsers.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memoryUsers[idx] = { ...this };
      return this;
    },
    toSafeObject: function () {
      const latest = memoryUsers.find((x) => x._id.toString() === this._id.toString()) || this;
      return {
        id: latest._id,
        fullName: latest.fullName,
        email: latest.email,
        role: latest.role,
        jobTitle: latest.jobTitle,
        vendor: latest.vendor,
        twoFactorEnabled: Boolean(latest.twoFactorEnabled),
      };
    },
  };

  const chain = {
    select: (fields) => Promise.resolve(obj),
    then: (fn) => Promise.resolve(obj).then(fn),
  };
  return chain;
};

User.findOne = (query = {}) => {
  const u = memoryUsers.find((user) => {
    if (query.email && user.email.toLowerCase() !== query.email.toLowerCase()) return false;
    return true;
  });

  if (!u) {
    return {
      select: () => Promise.resolve(null),
      then: (fn) => Promise.resolve(null).then(fn),
    };
  }

  const obj = {
    ...u,
    comparePassword: async function (p) {
      const currentHash = memoryUsers.find((x) => x._id.toString() === this._id.toString())?.password;
      return await bcrypt.compare(p, currentHash);
    },
    save: async function () {
      let pw = this.password;
      if (pw && !pw.startsWith('$2')) {
        pw = await bcrypt.hash(pw, 10);
      }
      this.password = pw;
      const idx = memoryUsers.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memoryUsers[idx] = { ...this };
      return this;
    },
    toSafeObject: function () {
      const latest = memoryUsers.find((x) => x._id.toString() === this._id.toString()) || this;
      return {
        id: latest._id,
        fullName: latest.fullName,
        email: latest.email,
        role: latest.role,
        jobTitle: latest.jobTitle,
        vendor: latest.vendor,
        twoFactorEnabled: Boolean(latest.twoFactorEnabled),
      };
    },
  };

  const chain = {
    select: (fields) => Promise.resolve(obj),
    then: (fn) => Promise.resolve(obj).then(fn),
  };
  return chain;
};

// Setup Mock Vendor queries
Vendor.findById = (id) => {
  const v = memoryVendors.find((item) => item._id.toString() === id.toString());
  if (!v) return Promise.resolve(null);
  const obj = {
    ...v,
    save: async function () {
      const idx = memoryVendors.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memoryVendors[idx] = { ...this };
      return this;
    },
    toObject: () => ({ ...v }),
  };
  return Promise.resolve(obj);
};

Vendor.findOne = (query = {}) => {
  const v = memoryVendors.find((item) => {
    if (query._id && item._id.toString() !== query._id.toString()) return false;
    if (query.user && item.user?.toString() !== query.user.toString()) return false;
    if (query.secureEmail && item.secureEmail?.toLowerCase() !== query.secureEmail.toLowerCase()) return false;
    if (query.$or) {
      const matches = query.$or.some((clause) => {
        if (clause.user && item.user?.toString() === clause.user.toString()) return true;
        if (clause.secureEmail && item.secureEmail?.toLowerCase() === clause.secureEmail.toLowerCase()) return true;
        return false;
      });
      return matches;
    }
    return true;
  });

  if (!v) return Promise.resolve(null);
  const obj = {
    ...v,
    save: async function () {
      const idx = memoryVendors.findIndex((x) => x._id.toString() === this._id.toString());
      if (idx >= 0) memoryVendors[idx] = { ...this };
      return this;
    },
    toObject: () => ({ ...v }),
  };
  return Promise.resolve(obj);
};

async function runVendorSettingsTests() {
  console.log('\n====================================================');
  console.log('🧪 Starting Vendor Settings, S3 Uploads & 2FA Suite');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  const assert = (condition, testName, details = '') => {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} - Details: ${details}`);
      failed++;
    }
  };

  // 1. Seed Initial Data
  const vendorDocId = new mongoose.Types.ObjectId();
  const vendorUserId = new mongoose.Types.ObjectId();
  const operatorUserId = new mongoose.Types.ObjectId();

  const hashedPw = await bcrypt.hash('Jimmy_vendor@123', 10);
  const operatorHashedPw = await bcrypt.hash('Operator@123', 10);

  memoryVendors = [
    {
      _id: vendorDocId,
      companyName: 'Apex Recovery Co.',
      vendorName: 'Apex Recovery Co.',
      entityName: 'Apex Recovery Corporation Ltd.',
      taxId: 'US-TX-99818273',
      headquartersAddress: '742 Evergreen Terrace, Sector 4, Houston, TX',
      hqLocation: 'Houston, TX',
      licenseNumber: 'LIC-TX-2024-991',
      materialType: 'Secondary Lead (Battery Scrap)',
      facilityImages: ['https://scrap-market-place.s3.amazonaws.com/facility-images/sample-fac-1.jpg'],
      certifications: [
        {
          name: 'ISO 14001:2015 Environmental Management',
          expiryDate: new Date('2027-12-31'),
          status: 'active',
          documentUrl: 'https://scrap-market-place.s3.amazonaws.com/certifications/iso14001.pdf',
          addedAt: new Date(),
        },
      ],
      operationalPreferences: {
        materialYieldTargetPercent: 96.5,
        plantCapacityMT: 1500,
        typicalLeadPurity: '99.98%',
      },
      listingDefaults: ['fobShipping', 'net30Payment'],
      notificationPreferences: {
        newOrderRequests: true,
        successfulSales: true,
        logisticsUpdates: true,
        priceAlerts: false,
      },
      complianceStatus: 'compliant',
      complianceLabel: 'ISO 14001, R2v3',
      addedBy: operatorUserId,
      user: vendorUserId,
      secureEmail: 'jimmy_vendor@gmail.com',
    },
  ];

  memoryUsers = [
    {
      _id: vendorUserId,
      fullName: 'Jimmy Vendor',
      jobTitle: 'Plant Operations Director',
      email: 'jimmy_vendor@gmail.com',
      password: hashedPw,
      role: 'vendor',
      vendor: vendorDocId,
      twoFactorEnabled: false,
      twoFactorSecret: '',
      twoFactorTempSecret: '',
    },
    {
      _id: operatorUserId,
      fullName: 'Chief Operator',
      jobTitle: 'Lead Procurement Executive',
      email: 'operator@leadtrack.com',
      password: operatorHashedPw,
      role: 'operator',
      twoFactorEnabled: false,
      twoFactorSecret: '',
      twoFactorTempSecret: '',
    },
  ];

  // ----------------------------------------------------
  // TEST 1: GET /api/vendor/settings
  // ----------------------------------------------------
  {
    const req = { user: memoryUsers[0], vendorId: vendorDocId };
    const res = createMockRes();
    await getVendorSettings(req, res, () => {});

    assert(res.statusCode === 200, 'GET /api/vendor/settings returns 200 OK');
    assert(res.body?.settings?.entityName === 'Apex Recovery Corporation Ltd.', 'Settings includes entityName');
    assert(res.body?.settings?.taxId === 'US-TX-99818273', 'Settings includes taxId');
    assert(res.body?.settings?.headquartersAddress.includes('Houston, TX'), 'Settings includes headquartersAddress');
    assert(Array.isArray(res.body?.settings?.facilityImages), 'Settings includes facilityImages array');
    assert(Array.isArray(res.body?.settings?.certifications), 'Settings includes certifications array');
    assert(res.body?.settings?.operationalPreferences?.plantCapacityMT === 1500, 'Settings includes operationalPreferences');
    assert(res.body?.user?.fullName === 'Jimmy Vendor', 'Settings includes user profile fullName');
    assert(res.body?.user?.email === 'jimmy_vendor@gmail.com', 'Settings includes user profile email');
    assert(res.body?.user?.twoFactorEnabled === false, 'Settings includes twoFactorEnabled status');
    assert(!res.body?.user?.twoFactorSecret && !res.body?.user?.password, 'Security: Never returns 2FA secret or password');
  }

  // ----------------------------------------------------
  // TEST 2: PUT /api/vendor/settings/profile (Validation & Update)
  // ----------------------------------------------------
  {
    // Empty field validation
    const badReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: { entityName: '', taxId: '123', headquartersAddress: 'ABC' },
    };
    const badRes = createMockRes();
    await updateVendorProfile(badReq, badRes, () => {});
    assert(badRes.statusCode === 400, 'Validation: Empty entityName rejected with 400');

    // Valid update
    const goodReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: {
        entityName: 'Apex Clean Energy Recycling LLC',
        taxId: 'TX-TAX-2026-999',
        headquartersAddress: '100 Industrial Parkway, Austin, TX 78701',
      },
    };
    const goodRes = createMockRes();
    await updateVendorProfile(goodReq, goodRes, () => {});
    assert(goodRes.statusCode === 200, 'PUT /api/vendor/settings/profile returns 200 OK');
    assert(memoryVendors[0].entityName === 'Apex Clean Energy Recycling LLC', 'Profile entityName successfully persisted');
    assert(memoryVendors[0].taxId === 'TX-TAX-2026-999', 'Profile taxId successfully persisted');
  }

  // ----------------------------------------------------
  // TEST 3: POST /api/vendor/settings/facility-images (Max 3 Limit & Upload)
  // ----------------------------------------------------
  {
    // Currently vendor has 1 image. Attempting to add 3 more (total 4) should be rejected.
    const excessReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      files: [
        { buffer: Buffer.from('img1'), originalname: 'fac1.jpg', mimetype: 'image/jpeg' },
        { buffer: Buffer.from('img2'), originalname: 'fac2.png', mimetype: 'image/png' },
        { buffer: Buffer.from('img3'), originalname: 'fac3.webp', mimetype: 'image/webp' },
      ],
    };
    const excessRes = createMockRes();
    await uploadFacilityImages(excessReq, excessRes, () => {});
    assert(excessRes.statusCode === 400 && excessRes.body?.message?.includes('Cannot exceed maximum of 3'), 'Validation: Upload exceeding 3 images limit rejected with 400');

    // Valid upload of 1 additional image (total becomes 2)
    const validUploadReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      files: [
        { buffer: Buffer.from('image-binary-data'), originalname: 'smelter_yard.jpg', mimetype: 'image/jpeg' },
      ],
    };
    const validUploadRes = createMockRes();
    await uploadFacilityImages(validUploadReq, validUploadRes, () => {});
    assert(validUploadRes.statusCode === 200, 'POST /api/vendor/settings/facility-images returns 200 OK');
    assert(memoryVendors[0].facilityImages.length === 2, 'Facility image URL appended to vendor record');
    assert(memoryVendors[0].facilityImages[1].includes('smelter_yard'), 'Uploaded image URL contains filename');
  }

  // ----------------------------------------------------
  // TEST 4: Certifications (GET & POST with 'pending' default status)
  // ----------------------------------------------------
  {
    // GET certifications
    const getCertsReq = { user: memoryUsers[0], vendorId: vendorDocId };
    const getCertsRes = createMockRes();
    await getVendorCertifications(getCertsReq, getCertsRes, () => {});
    assert(getCertsRes.statusCode === 200, 'GET /api/vendor/certifications returns 200 OK');
    assert(getCertsRes.body?.certifications?.length === 1, 'Returns existing certifications list');

    // POST certification with document upload
    const postCertReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: {
        name: 'R2v3 Sustainable Electronics Recycling',
        expiryDate: '2028-06-30',
      },
      files: [
        { buffer: Buffer.from('pdf-binary-data'), originalname: 'R2v3_Audit.pdf', mimetype: 'application/pdf' },
      ],
    };
    const postCertRes = createMockRes();
    await addVendorCertification(postCertReq, postCertRes, () => {});
    assert(postCertRes.statusCode === 201, 'POST /api/vendor/certifications returns 201 Created');
    assert(postCertRes.body?.certification?.status === 'pending', 'New certification defaults to status "pending" (not active)');
    assert(postCertRes.body?.certification?.name === 'R2v3 Sustainable Electronics Recycling', 'Certification name stored correctly');
    assert(memoryVendors[0].certifications.length === 2, 'New certification added to vendor certifications list');
  }

  // ----------------------------------------------------
  // TEST 5: Operational Preferences & Trade Defaults
  // ----------------------------------------------------
  {
    // Invalid listing default rejected
    const badPrefReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: {
        listingDefaults: ['invalidOption'],
      },
    };
    const badPrefRes = createMockRes();
    await updateOperationalPreferences(badPrefReq, badPrefRes, () => {});
    assert(badPrefRes.statusCode === 400, 'Validation: Invalid listingDefault option rejected with 400');

    // Valid update
    const goodPrefReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: {
        materialYieldTargetPercent: 97.2,
        plantCapacityMT: 2000,
        typicalLeadPurity: '99.99%',
        listingDefaults: ['fobShipping', 'ddpGlobal', 'net30Payment'],
      },
    };
    const goodPrefRes = createMockRes();
    await updateOperationalPreferences(goodPrefReq, goodPrefRes, () => {});
    assert(goodPrefRes.statusCode === 200, 'PUT /api/vendor/settings/operational-preferences returns 200 OK');
    assert(memoryVendors[0].operationalPreferences.materialYieldTargetPercent === 97.2, 'materialYieldTargetPercent updated');
    assert(memoryVendors[0].operationalPreferences.plantCapacityMT === 2000, 'plantCapacityMT updated');
    assert(memoryVendors[0].listingDefaults.includes('ddpGlobal'), 'listingDefaults updated');
  }

  // ----------------------------------------------------
  // TEST 6: Notification Preferences
  // ----------------------------------------------------
  {
    const notifReq = {
      user: memoryUsers[0],
      vendorId: vendorDocId,
      body: {
        newOrderRequests: true,
        successfulSales: true,
        logisticsUpdates: false,
        priceAlerts: true,
      },
    };
    const notifRes = createMockRes();
    await updateNotificationPreferences(notifReq, notifRes, () => {});
    assert(notifRes.statusCode === 200, 'PUT /api/vendor/settings/notifications returns 200 OK');
    assert(memoryVendors[0].notificationPreferences.logisticsUpdates === false, 'Notification preference updated (logisticsUpdates: false)');
    assert(memoryVendors[0].notificationPreferences.priceAlerts === true, 'Notification preference updated (priceAlerts: true)');
  }

  // ----------------------------------------------------
  // TEST 7: Account Details (Disallow Email Change)
  // ----------------------------------------------------
  {
    // Disallow email change attempt
    const emailAttemptReq = {
      user: memoryUsers[0],
      body: {
        fullName: 'Jimmy Parekh',
        jobTitle: 'VP Operations',
        email: 'new_unverified_email@gmail.com',
      },
    };
    const emailAttemptRes = createMockRes();
    await updateAccountDetails(emailAttemptReq, emailAttemptRes, () => {});
    assert(emailAttemptRes.statusCode === 400 && emailAttemptRes.body?.message?.includes('Email changes require secondary verification'), 'Security: Email change attempt rejected with 400');

    // Valid account details update
    const validAccReq = {
      user: memoryUsers[0],
      body: {
        fullName: 'Jimmy Parekh',
        jobTitle: 'VP Operations & Supply',
      },
    };
    const validAccRes = createMockRes();
    await updateAccountDetails(validAccReq, validAccRes, () => {});
    assert(validAccRes.statusCode === 200, 'PUT /api/vendor/settings/account returns 200 OK');
    assert(memoryUsers[0].fullName === 'Jimmy Parekh', 'fullName updated');
    assert(memoryUsers[0].jobTitle === 'VP Operations & Supply', 'jobTitle updated');
  }

  // ----------------------------------------------------
  // TEST 8: Password Change
  // ----------------------------------------------------
  {
    // Wrong current password rejected (401)
    const badPwReq = {
      user: memoryUsers[0],
      body: {
        currentPassword: 'WrongPassword123!',
        newPassword: 'BrandNewPassword123!',
        confirmNewPassword: 'BrandNewPassword123!',
      },
    };
    const badPwRes = createMockRes();
    await changePassword(badPwReq, badPwRes, () => {});
    assert(badPwRes.statusCode === 401, 'Password Change: Wrong current password rejected with 401');

    // Weak password rejected (400)
    const weakPwReq = {
      user: memoryUsers[0],
      body: {
        currentPassword: 'Jimmy_vendor@123',
        newPassword: 'weak',
        confirmNewPassword: 'weak',
      },
    };
    const weakPwRes = createMockRes();
    await changePassword(weakPwReq, weakPwRes, () => {});
    assert(weakPwRes.statusCode === 400, 'Password Change: Weak new password rejected with 400');

    // Valid password change
    const validPwReq = {
      user: memoryUsers[0],
      body: {
        currentPassword: 'Jimmy_vendor@123',
        newPassword: 'BrandNewPassword123!',
        confirmNewPassword: 'BrandNewPassword123!',
      },
    };
    const validPwRes = createMockRes();
    await changePassword(validPwReq, validPwRes, () => {});
    assert(validPwRes.statusCode === 200, 'Password Change: Valid update succeeds with 200 OK');

    // Verify user can log in with new password
    const loginNewPwReq = {
      body: { email: 'jimmy_vendor@gmail.com', password: 'BrandNewPassword123!' },
    };
    const loginNewPwRes = createMockRes();
    await login(loginNewPwReq, loginNewPwRes, () => {});
    assert(loginNewPwRes.statusCode === 200 && Boolean(loginNewPwRes.body?.token), 'Login: Successful with newly updated password');
  }

  // ----------------------------------------------------
  // TEST 9: Non-2FA Login Flow (Unchanged Experience)
  // ----------------------------------------------------
  {
    const non2faReq = {
      body: { email: 'jimmy_vendor@gmail.com', password: 'BrandNewPassword123!' },
    };
    const non2faRes = createMockRes();
    await login(non2faReq, non2faRes, () => {});
    assert(non2faRes.statusCode === 200, 'Non-2FA Login: Returns 200 OK');
    assert(Boolean(non2faRes.body?.token), 'Non-2FA Login: Directly returns full JWT token immediately');
    assert(!non2faRes.body?.requires2FA, 'Non-2FA Login: requires2FA flag is false/unset');
  }

  // ----------------------------------------------------
  // TEST 10: TOTP 2FA Setup, Verify & Login Flow
  // ----------------------------------------------------
  let totpSecret = '';
  {
    // A. Setup
    const setupReq = { user: memoryUsers[0] };
    const setupRes = createMockRes();
    await setup2FA(setupReq, setupRes, () => {});
    assert(setupRes.statusCode === 200, '2FA Setup: Returns 200 OK');
    assert(setupRes.body?.qrCode?.startsWith('data:image/png;base64,'), '2FA Setup: Returns scannable QR Code data URL');
    assert(Boolean(setupRes.body?.secret), '2FA Setup: Returns TOTP secret key');
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Setup: 2FA is NOT enabled until verified');
    totpSecret = setupRes.body.secret;

    // B. Verify with bad code (400)
    const badCodeReq = {
      user: memoryUsers[0],
      body: { code: '000000' },
    };
    const badCodeRes = createMockRes();
    await verify2FA(badCodeReq, badCodeRes, () => {});
    assert(badCodeRes.statusCode === 400, '2FA Verify: Invalid 6-digit code rejected with 400');
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Verify: 2FA remains disabled on invalid code');

    // C. Verify with valid TOTP code
    const validCode = generateSync({ secret: totpSecret });
    const goodCodeReq = {
      user: memoryUsers[0],
      body: { code: validCode },
    };
    const goodCodeRes = createMockRes();
    await verify2FA(goodCodeReq, goodCodeRes, () => {});
    assert(goodCodeRes.statusCode === 200, '2FA Verify: Valid code enables 2FA with 200 OK');
    assert(memoryUsers[0].twoFactorEnabled === true, '2FA Verify: user.twoFactorEnabled is now true in DB');

    // D. Attempt Login with 2FA Enabled -> Prompted with pendingToken
    const login2faReq = {
      body: { email: 'jimmy_vendor@gmail.com', password: 'BrandNewPassword123!' },
    };
    const login2faRes = createMockRes();
    await login(login2faReq, login2faRes, () => {});
    assert(login2faRes.statusCode === 200, '2FA Login: Returns 200 OK');
    assert(login2faRes.body?.requires2FA === true, '2FA Login: requires2FA flag is true');
    assert(Boolean(login2faRes.body?.pendingToken), '2FA Login: Returns short-lived pendingToken');
    assert(!login2faRes.body?.token, 'Security: Does NOT return real session JWT until 2FA code is verified');

    const pendingToken = login2faRes.body.pendingToken;

    // E. 2FA Login Verify: Invalid code rejected (400)
    const badLoginVerifyReq = {
      body: { pendingToken, code: '111111' },
    };
    const badLoginVerifyRes = createMockRes();
    await loginVerify2FA(badLoginVerifyReq, badLoginVerifyRes, () => {});
    assert(badLoginVerifyRes.statusCode === 400, '2FA Login Verify: Bad code rejected with 400');

    // F. 2FA Login Verify: Valid code returns full JWT
    const freshCode = generateSync({ secret: totpSecret });
    const goodLoginVerifyReq = {
      body: { pendingToken, code: freshCode },
    };
    const goodLoginVerifyRes = createMockRes();
    await loginVerify2FA(goodLoginVerifyReq, goodLoginVerifyRes, () => {});
    assert(goodLoginVerifyRes.statusCode === 200, '2FA Login Verify: Valid code returns 200 OK');
    assert(Boolean(goodLoginVerifyRes.body?.token), '2FA Login Verify: Full JWT token successfully issued');
    assert(goodLoginVerifyRes.body?.user?.email === 'jimmy_vendor@gmail.com', '2FA Login Verify: Returns user profile');
  }

  // ----------------------------------------------------
  // TEST 11: Disable 2FA (Requires Password + Valid Code)
  // ----------------------------------------------------
  {
    // Wrong password rejected (401)
    const badPwDisableReq = {
      user: memoryUsers[0],
      body: { password: 'WrongPassword!', code: generateSync({ secret: totpSecret }) },
    };
    const badPwDisableRes = createMockRes();
    await disable2FA(badPwDisableReq, badPwDisableRes, () => {});
    assert(badPwDisableRes.statusCode === 401, '2FA Disable: Wrong password rejected with 401');

    // Valid disable
    const goodDisableReq = {
      user: memoryUsers[0],
      body: { password: 'BrandNewPassword123!', code: generateSync({ secret: totpSecret }) },
    };
    const goodDisableRes = createMockRes();
    await disable2FA(goodDisableReq, goodDisableRes, () => {});
    assert(goodDisableRes.statusCode === 200, '2FA Disable: Valid password + code disables 2FA with 200 OK');
    assert(memoryUsers[0].twoFactorEnabled === false, '2FA Disable: user.twoFactorEnabled is now false');

    // Confirm login reverts to standard non-2FA flow
    const revertedLoginReq = {
      body: { email: 'jimmy_vendor@gmail.com', password: 'BrandNewPassword123!' },
    };
    const revertedLoginRes = createMockRes();
    await login(revertedLoginReq, revertedLoginRes, () => {});
    assert(revertedLoginRes.statusCode === 200 && Boolean(revertedLoginRes.body?.token) && !revertedLoginRes.body?.requires2FA, '2FA Disable: Login immediately returns full JWT without 2FA step');
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('✨ All Vendor Settings, S3 Uploads & 2FA tests passed perfectly!\n');
    process.exit(0);
  }
}

runVendorSettingsTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});

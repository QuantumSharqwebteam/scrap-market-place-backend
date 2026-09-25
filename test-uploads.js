import jwt from 'jsonwebtoken';
import { getPresignedUploadUrl } from './src/controllers/uploadController.js';
import { protect } from './src/middleware/authMiddleware.js';
import { updateVendor, createVendor } from './src/controllers/vendorController.js';

import dotenv from 'dotenv';
dotenv.config();

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_marketplace_2026';
process.env.JWT_EXPIRES_IN = '1h';
process.env.AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID || 'mock_test_aws_key_id';
process.env.AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY || 'mock_test_aws_secret_key';
process.env.AWS_BUCKET_NAME = process.env.AWS_BUCKET_NAME || 'scrap-market-place';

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

const runUploadTests = async () => {
  console.log('\n====================================================');
  console.log('🧪 Starting Presigned S3 Upload & PDF Security Test Suite');
  console.log('====================================================\n');

  const operatorUser = {
    _id: '67bcb0010000000000000001',
    role: 'operator',
    fullName: 'Test Operator',
  };

  // ----------------------------------------------------
  // Test 1: Unauthenticated request rejected by protect middleware
  // ----------------------------------------------------
  const unauthReq = {
    headers: {},
  };
  const unauthRes = createMockRes();
  let unauthNextCalled = false;
  await protect(unauthReq, unauthRes, () => {
    unauthNextCalled = true;
  });
  assert(
    unauthRes.statusCode === 401 && !unauthNextCalled,
    'Security: Unauthenticated request to presign route rejected with 401'
  );

  // ----------------------------------------------------
  // Test 2: Missing file name rejected (400)
  // ----------------------------------------------------
  const missingNameReq = {
    user: operatorUser,
    body: {
      fileName: '',
      fileType: 'application/pdf',
    },
  };
  const missingNameRes = createMockRes();
  await getPresignedUploadUrl(missingNameReq, missingNameRes, (err) => {});
  assert(
    missingNameRes.statusCode === 400 && missingNameRes.body?.message?.includes('file name is required'),
    'Validation: Missing fileName rejected with 400'
  );

  // ----------------------------------------------------
  // Test 3: Non-PDF file type / extension rejected (400)
  // ----------------------------------------------------
  const exeReq = {
    user: operatorUser,
    body: {
      fileName: 'malware.exe',
      fileType: 'application/x-msdownload',
    },
  };
  const exeRes = createMockRes();
  await getPresignedUploadUrl(exeReq, exeRes, (err) => {});
  assert(
    exeRes.statusCode === 400 && exeRes.body?.message?.includes('Only PDF documents'),
    'Validation: Non-PDF executable file (.exe) rejected with 400'
  );

  const jpgReq = {
    user: operatorUser,
    body: {
      fileName: 'photo.jpg',
      fileType: 'image/jpeg',
    },
  };
  const jpgRes = createMockRes();
  await getPresignedUploadUrl(jpgReq, jpgRes, (err) => {});
  assert(
    jpgRes.statusCode === 400 && jpgRes.body?.message?.includes('Only PDF documents'),
    'Validation: Non-PDF image file (.jpg) rejected with 400'
  );

  // ----------------------------------------------------
  // Test 4: File exceeding 10MB limit rejected (400)
  // ----------------------------------------------------
  const oversizedReq = {
    user: operatorUser,
    body: {
      fileName: 'oversized_audit.pdf',
      fileType: 'application/pdf',
      fileSize: 12 * 1024 * 1024, // 12 MB
    },
  };
  const oversizedRes = createMockRes();
  await getPresignedUploadUrl(oversizedReq, oversizedRes, (err) => {});
  assert(
    oversizedRes.statusCode === 400 && oversizedRes.body?.message?.includes('10 MB'),
    'Validation: Oversized file (>10MB) rejected with 400'
  );

  // ----------------------------------------------------
  // Test 5: Missing AWS_REGION rejected with 500
  // ----------------------------------------------------
  delete process.env.AWS_REGION;
  const noRegionReq = {
    user: operatorUser,
    body: {
      fileName: 'ISO_14001.pdf',
      fileType: 'application/pdf',
      fileSize: 2 * 1024 * 1024,
    },
  };
  const noRegionRes = createMockRes();
  await getPresignedUploadUrl(noRegionReq, noRegionRes, (err) => {});
  assert(
    noRegionRes.statusCode === 500 && noRegionRes.body?.message?.includes('AWS_REGION'),
    'Configuration: Missing AWS_REGION safely caught and returns 500 error requiring region setup'
  );

  // ----------------------------------------------------
  // Test 6: Presigned URL generation when region is set
  // ----------------------------------------------------
  process.env.AWS_REGION = 'us-east-1';
  const validPresignReq = {
    user: operatorUser,
    body: {
      fileName: 'ISO_14001_Audit_Report.pdf',
      fileType: 'application/pdf',
      fileSize: 1024 * 1024, // 1 MB
    },
  };
  const validPresignRes = createMockRes();
  await getPresignedUploadUrl(validPresignReq, validPresignRes, (err) => {});
  assert(
    validPresignRes.statusCode === 200 &&
      validPresignRes.body?.presignedUrl &&
      validPresignRes.body?.presignedUrl.includes('scrap-market-place') &&
      validPresignRes.body?.fileUrl &&
      validPresignRes.body?.fileUrl.endsWith('.pdf'),
    'Presign Flow: Valid PDF request returns signed S3 upload URL & final file URL'
  );

  // ----------------------------------------------------
  // Test 7: S3 URL structure handles specific non-us-east-1 regions
  // ----------------------------------------------------
  process.env.AWS_REGION = 'us-west-2';
  const westPresignRes = createMockRes();
  await getPresignedUploadUrl(validPresignReq, westPresignRes, (err) => {});
  assert(
    westPresignRes.statusCode === 200 &&
      westPresignRes.body?.fileUrl.includes('.s3.us-west-2.amazonaws.com/certifications/'),
    'S3 Region URL: Regional endpoints correctly formatted in output fileUrl'
  );

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('====================================================\n');
  process.exit(failedCount > 0 ? 1 : 0);
};

runUploadTests();

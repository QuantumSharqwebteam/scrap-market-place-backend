process.env.NODE_ENV = 'test';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

import { connectDB } from './src/config/db.js';
import User from './src/models/User.js';
import Vendor from './src/models/Vendor.js';
import Lot from './src/models/Lot.js';
import ListingOption from './src/models/ListingOption.js';
import app from './src/server.js';
import http from 'http';

let server;
let baseUrl;

function makeRequest(path, options = {}) {
  const url = new URL(path, baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          let json;
          try {
            json = JSON.parse(rawData);
          } catch {
            json = { raw: rawData };
          }
          resolve({ status: res.statusCode, data: json });
        });
      }
    );
    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('--- STARTING VENDOR CREATE LISTING AUTOMATED TESTS ---');
  console.log('======================================================\n');

  await connectDB();

  // Start test server on random port
  server = app.listen(0);
  const port = server.address().port;
  baseUrl = `http://localhost:${port}`;
  console.log(`Test server running at ${baseUrl}`);

  const jwtSecret = process.env.JWT_SECRET || 'super_secret_jwt_key_leadtrack_industrial_2026';

  // Setup Test Operator (For Role & Unchanged test)
  let operatorUser = await User.findOne({ email: 'test_listing_operator@test.com' });
  if (!operatorUser) {
    operatorUser = await User.create({
      fullName: 'LeadTrack Smelter Operator',
      jobTitle: 'Senior Smelter Manager',
      email: 'test_listing_operator@test.com',
      password: 'Password123!',
      role: 'operator',
      status: 'active',
    });
  }
  const operatorToken = jwt.sign({ id: operatorUser._id, role: 'operator' }, jwtSecret, { expiresIn: '1h' });

  // 1. Setup Test Vendor 1
  let vendor1User = await User.findOne({ email: 'test_listing_vendor1@test.com' });
  if (!vendor1User) {
    vendor1User = await User.create({
      fullName: 'Apex Recovery Lead Seller',
      jobTitle: 'Logistics Manager',
      email: 'test_listing_vendor1@test.com',
      password: 'Password123!',
      role: 'vendor',
      status: 'active',
    });
  }

  let vendor1 = await Vendor.findOne({ user: vendor1User._id });
  if (!vendor1) {
    vendor1 = await Vendor.create({
      user: vendor1User._id,
      companyName: 'Apex Battery Smelting LLC',
      location: 'Detroit, MI Facility',
      facilityLocation: 'Detroit, MI Facility',
      hqLocation: 'Detroit, MI',
      materialType: 'Lead-Acid Batteries',
      primaryMaterial: 'Lead-Acid Batteries',
      contactEmail: vendor1User.email,
      secureEmail: vendor1User.email,
      leadManagerName: 'Alex Apex',
      monthlyCapacity: 450,
      licenseNumber: 'LIC-MI-2026-001',
      complianceStatus: 'compliant',
      addedBy: operatorUser._id,
    });
  }

  const token1 = jwt.sign({ id: vendor1User._id, role: 'vendor' }, jwtSecret, { expiresIn: '1h' });

  // 2. Setup Test Vendor 2 (For Scoping & Security tests)
  let vendor2User = await User.findOne({ email: 'test_listing_vendor2@test.com' });
  if (!vendor2User) {
    vendor2User = await User.create({
      fullName: 'Midwest Scrap Refiners',
      jobTitle: 'Plant Operator',
      email: 'test_listing_vendor2@test.com',
      password: 'Password123!',
      role: 'vendor',
      status: 'active',
    });
  }

  let vendor2 = await Vendor.findOne({ user: vendor2User._id });
  if (!vendor2) {
    vendor2 = await Vendor.create({
      user: vendor2User._id,
      companyName: 'Midwest Lead Corp',
      location: 'Chicago, IL',
      facilityLocation: 'Chicago, IL Facility',
      hqLocation: 'Chicago, IL',
      materialType: 'Soft Lead Ingots',
      primaryMaterial: 'Soft Lead Ingots',
      contactEmail: vendor2User.email,
      secureEmail: vendor2User.email,
      leadManagerName: 'Bob Midwest',
      monthlyCapacity: 600,
      licenseNumber: 'LIC-IL-2026-002',
      complianceStatus: 'compliant',
      addedBy: operatorUser._id,
    });
  }

  const token2 = jwt.sign({ id: vendor2User._id, role: 'vendor' }, jwtSecret, { expiresIn: '1h' });

  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Database Dropdown Options Endpoint
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 1: Dropdown Options API ---');
    const optionsRes = await makeRequest('/api/vendor-portal/listings/options', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert(optionsRes.status === 200, 'GET /listings/options returns status 200');
    assert(optionsRes.data?.data?.materialTypes?.length > 0, 'Returns database-loaded materialTypes');
    assert(optionsRes.data?.data?.packagingTypes?.length > 0, 'Returns database-loaded packagingTypes');
    assert(optionsRes.data?.data?.incoterms?.length > 0, 'Returns database-loaded incoterms');

    // ------------------------------------------------------------------------
    // TEST 2: Vendor Suggested Locations
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 2: Vendor Suggested Locations ---');
    const locRes = await makeRequest('/api/vendor-portal/listings/locations', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert(locRes.status === 200, 'GET /listings/locations returns status 200');
    assert(Array.isArray(locRes.data?.data), 'Returns locations array');

    // ------------------------------------------------------------------------
    // TEST 3: Create & Update Draft
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 3: Save and Restore Draft ---');
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0];
    const draftPayload = {
      materialType: 'Soft Lead Ingots',
      purityGrade: 99.97,
      quantityMT: 25.0,
      packagingType: 'Steel Strapped Bundles',
      pickupLocation: 'Detroit, MI Facility Yard #3',
      availabilityDate: futureDate,
      shippingTerms: 'EXW',
      askingPricePerKg: 2.15,
      certificationAccepted: true,
      draftStep: 2,
      // Requires region options in the database (npm run seed:options)
      region: 'north_america',
    };

    const saveDraftRes = await makeRequest('/api/vendor-portal/listings/draft', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: draftPayload,
    });
    assert(saveDraftRes.status === 200, 'POST /listings/draft returns status 200');
    assert(saveDraftRes.data?.data?.isDraft === true, 'Draft lot has isDraft: true');
    assert(saveDraftRes.data?.data?.status === 'draft', 'Draft lot has status: "draft"');
    assert(saveDraftRes.data?.data?.quantity === 25, 'Quantity synchronized correctly');
    const savedDraftId = saveDraftRes.data?.data?._id;

    const getDraftRes = await makeRequest('/api/vendor-portal/listings/draft', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert(getDraftRes.status === 200, 'GET /listings/draft returns status 200');
    assert(getDraftRes.data?.data?._id === savedDraftId, 'Active draft matches saved draft ID');

    // ------------------------------------------------------------------------
    // TEST 4: Security & Cross-Vendor Scoping
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 4: Vendor Draft Scoping ---');
    // Vendor 2 tries to discard Vendor 1's draft
    const crossDiscardRes = await makeRequest(`/api/vendor-portal/listings/draft/${savedDraftId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert(crossDiscardRes.status === 404, 'Vendor 2 cannot discard Vendor 1 draft (returns 404)');

    // ------------------------------------------------------------------------
    // TEST 5: Server-side Publish Validation Rejections
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 5: Server-side Publish Validation ---');
    // Missing certification
    const invalidCertRes = await makeRequest('/api/vendor-portal/listings/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: { ...draftPayload, certificationAccepted: false },
    });
    assert(invalidCertRes.status === 400, 'Publish fails (400) when certificationAccepted is false');
    assert(Boolean(invalidCertRes.data?.errors?.certificationAccepted), 'Returns certification error message');

    // Invalid purity (> 100)
    const invalidPurityRes = await makeRequest('/api/vendor-portal/listings/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: { ...draftPayload, purityGrade: 105 },
    });
    assert(invalidPurityRes.status === 400, 'Publish fails (400) when purityGrade > 100');

    // Invalid quantity (<= 0)
    const invalidQtyRes = await makeRequest('/api/vendor-portal/listings/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: { ...draftPayload, quantityMT: 0 },
    });
    assert(invalidQtyRes.status === 400, 'Publish fails (400) when quantityMT <= 0');

    // Past availability date
    const pastDate = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0];
    const invalidDateRes = await makeRequest('/api/vendor-portal/listings/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: { ...draftPayload, availabilityDate: pastDate },
    });
    assert(invalidDateRes.status === 400, 'Publish fails (400) when availabilityDate is in the past');

    // ------------------------------------------------------------------------
    // TEST 6: Successful Publish to Marketplace
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 6: Publish Valid Listing ---');
    const validPublishRes = await makeRequest('/api/vendor-portal/listings/publish', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        draftId: savedDraftId,
        ...draftPayload,
        certificationAccepted: true,
      },
    });
    assert(validPublishRes.status === 201, 'POST /listings/publish returns status 201 Created');
    const publishedLot = validPublishRes.data?.data;
    assert(Boolean(publishedLot?.lotId), 'Published lot has formal lotId assigned');
    assert(publishedLot?.status === 'Available', 'Published lot status is "Available"');
    assert(publishedLot?.isDraft === false, 'Published lot isDraft is false');

    // Check that published lot appears in public/operator marketplace
    const marketplaceRes = await makeRequest('/api/lots', {
      headers: { Authorization: `Bearer ${operatorToken}` },
    });
    const foundInMarketplace = marketplaceRes.data?.lots?.some((l) => l._id === publishedLot._id || l.lotId === publishedLot.lotId);
    assert(foundInMarketplace, 'Published lot is present in Marketplace lots list');

    // ------------------------------------------------------------------------
    // TEST 7: Template Search & Cloning
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 7: Templates Search & Cloning ---');
    const templatesRes = await makeRequest('/api/vendor-portal/listings/templates?search=Soft', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert(templatesRes.status === 200, 'GET /listings/templates returns status 200');
    assert(templatesRes.data?.data?.length > 0, 'Finds previous published lot as template');
    const templateItem = templatesRes.data.data[0];
    assert(templateItem.purityGrade === 99.97, 'Template preserves purity grade specification');

    // ------------------------------------------------------------------------
    // TEST 8: Lab Analysis S3 Presigned URL Upload Endpoint
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 8: Presigned S3 Upload for Lab Analysis ---');
    const presignRes = await makeRequest('/api/uploads/presign', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        fileName: 'spectrometer-analysis-batch-905.pdf',
        fileType: 'application/pdf',
        fileSize: 1024 * 1024 * 2, // 2 MB
        folder: 'lab-analysis',
      },
    });
    assert(presignRes.status === 200, 'POST /api/uploads/presign for lab-analysis returns status 200');
    assert(Boolean(presignRes.data?.uploadUrl), 'Returns S3 presigned uploadUrl');
    assert(Boolean(presignRes.data?.downloadUrl), 'Returns S3 persistent downloadUrl');

    // Test rejection of oversized file (> 5MB)
    const oversizedRes = await makeRequest('/api/uploads/presign', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        fileName: 'huge-file.pdf',
        fileType: 'application/pdf',
        fileSize: 1024 * 1024 * 7, // 7 MB
        folder: 'lab-analysis',
      },
    });
    assert(oversizedRes.status === 400, 'Rejects lab analysis file exceeding 5 MB limit');

    // ------------------------------------------------------------------------
    // TEST 9: Discard Draft
    // ------------------------------------------------------------------------
    console.log('\n--- TEST 9: Discard Draft ---');
    // Create new draft to discard
    const newDraftRes = await makeRequest('/api/vendor-portal/listings/draft', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: { materialType: 'Lead Dross & Skimmings', quantityMT: 10 },
    });
    const draftToDiscardId = newDraftRes.data?.data?._id;

    const discardRes = await makeRequest(`/api/vendor-portal/listings/draft/${draftToDiscardId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert(discardRes.status === 200, 'DELETE /listings/draft/:id returns status 200');

    // Verify it is gone
    const checkDraft = await Lot.findById(draftToDiscardId);
    assert(checkDraft === null, 'Discarded draft is permanently removed from database');
  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    console.log('\n======================================================');
    console.log(`--- TEST RESULTS: ${passed} PASSED, ${failed} FAILED ---`);
    console.log('======================================================\n');
    server.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTests();

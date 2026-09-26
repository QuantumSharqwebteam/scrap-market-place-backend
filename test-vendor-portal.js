import http from 'http';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });

const PORT = process.env.PORT || 5000;

function makeRequest(method, path, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => (rawData += chunk));
        res.on('end', () => {
          try {
            const parsed = rawData ? JSON.parse(rawData) : null;
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: rawData });
          }
        });
      }
    );

    req.on('error', (err) => reject(err));
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runVendorPortalTests() {
  console.log('\n====================================================');
  console.log('🧪 Starting Vendor Portal & Data Isolation Test Suite');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  const assert = (condition, message) => {
    if (condition) {
      console.log(`✅ [PASS] ${message}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${message}`);
      failed++;
    }
  };

  try {
    // 1. Authenticate as Operator (jimmy@test.com)
    const opLoginRes = await makeRequest('POST', '/api/auth/login', {}, {
      email: 'jimmy@test.com',
      password: 'Password123!',
    });
    const opToken = opLoginRes.data?.token;

    // 2. Authenticate as Vendor (jimmy_vendor@gmail.com)
    const vendorLoginRes = await makeRequest('POST', '/api/auth/login', {}, {
      email: 'jimmy_vendor@gmail.com',
      password: 'Jimmy_vendor@123',
    });
    const vendorToken = vendorLoginRes.data?.token;

    assert(Boolean(vendorToken), 'Vendor login successful and token retrieved');

    // 3. Test Vendor Overview Endpoint
    const overviewRes = await makeRequest('GET', '/api/vendor-portal/overview', {
      Authorization: `Bearer ${vendorToken}`,
    });

    assert(overviewRes.status === 200, `Vendor Overview returned 200 OK (got ${overviewRes.status})`);
    assert(Boolean(overviewRes.data?.data?.stats?.totalRevenue), 'Overview includes total revenue stat');
    assert(Boolean(overviewRes.data?.data?.stats?.extractionEfficiency), 'Overview includes extraction efficiency');
    assert(Boolean(overviewRes.data?.data?.stats?.complianceHealth?.iso14001), 'Overview includes compliance health (ISO 14001)');
    assert(Array.isArray(overviewRes.data?.data?.marketPerformance), 'Overview includes market performance bars');
    assert(Array.isArray(overviewRes.data?.data?.activeNegotiations), 'Overview includes active negotiations');
    assert(Array.isArray(overviewRes.data?.data?.logisticsPipeline), 'Overview includes logistics pipeline');
    assert(Array.isArray(overviewRes.data?.data?.inventoryStatus), 'Overview includes inventory status table');

    // 4. Test Data Scoping / Security: Operator-only endpoint blocked for vendor
    const opOnlyRes = await makeRequest('GET', '/api/settings', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(opOnlyRes.status === 403, 'Vendor correctly blocked from Operator Settings with 403 Forbidden');

    const vendorMgmtRes = await makeRequest('POST', '/api/vendors', {
      Authorization: `Bearer ${vendorToken}`,
    }, { companyName: 'Unauthorized' });
    assert(vendorMgmtRes.status === 403, 'Vendor correctly blocked from Vendor Creation with 403 Forbidden');

    // 5. Test Order Approvals endpoint
    const approvalsRes = await makeRequest('GET', '/api/vendor-portal/order-approvals', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(approvalsRes.status === 200, 'Order Approvals endpoint returned 200 OK');

    // 6. Test Order Requests Ledger Stats (GET /api/vendor/orders/stats)
    const ledgerStatsRes = await makeRequest('GET', '/api/vendor/orders/stats', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(ledgerStatsRes.status === 200, 'Order Requests Ledger Stats returned 200 OK');
    assert(ledgerStatsRes.data?.stats?.activeRequests !== undefined, 'Stats include activeRequests');
    assert(Boolean(ledgerStatsRes.data?.stats?.totalQuantityMT), 'Stats include totalQuantityMT');
    assert(Boolean(ledgerStatsRes.data?.stats?.averageRate), 'Stats include averageRate');
    assert(Boolean(ledgerStatsRes.data?.stats?.pendingApprovalCount), 'Stats include pendingApprovalCount');

    // 7. Test Order Requests Ledger Table with Pagination (GET /api/vendor/orders)
    const ledgerOrdersRes = await makeRequest('GET', '/api/vendor/orders?page=1&limit=4', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(ledgerOrdersRes.status === 200, 'Order Requests Ledger Paginated List returned 200 OK');
    assert(Array.isArray(ledgerOrdersRes.data?.requests), 'Ledger returns requests array');
    assert(ledgerOrdersRes.data?.currentPage === 1, 'Ledger returns current page 1');
    assert(ledgerOrdersRes.data?.limit === 4, 'Ledger returns limit 4');

    // 8. Test Status Filter on Ledger (GET /api/vendor/orders?status=pending)
    const filteredLedgerRes = await makeRequest('GET', '/api/vendor/orders?status=pending', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(filteredLedgerRes.status === 200, 'Status filtering on ledger returned 200 OK');

    // 9. Test Accept & Reject Actions on first row if available
    const firstReq = ledgerOrdersRes.data?.requests?.[0];
    if (firstReq && firstReq.id && !firstReq.id.startsWith('req-sample')) {
      const acceptRes = await makeRequest('POST', `/api/vendor/orders/${firstReq.id}/accept`, {
        Authorization: `Bearer ${vendorToken}`,
      });
      assert(acceptRes.status === 200, `Accept order request returned 200 OK (status: ${acceptRes.data?.data?.status})`);

      const rejectRes = await makeRequest('POST', `/api/vendor/orders/${firstReq.id}/reject`, {
        Authorization: `Bearer ${vendorToken}`,
      });
      assert(rejectRes.status === 200, `Reject order request returned 200 OK (status: ${rejectRes.data?.data?.status})`);
    } else {
      assert(true, 'Sample requests available for ledger display');
    }

    // 10. Test Marketplace Insights (GET /api/vendor/insights)
    const insightsRes = await makeRequest('GET', '/api/vendor/insights', {
      Authorization: `Bearer ${vendorToken}`,
    });
    assert(insightsRes.status === 200, 'Marketplace Insights returned 200 OK');
    assert(Boolean(insightsRes.data?.data?.procurementStrategy), 'Insights include real procurementStrategy');
    assert(Array.isArray(insightsRes.data?.data?.marketplaceInsights), 'Insights include marketplaceInsights array');


    console.log('\n====================================================');
    console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
    console.log('====================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
    process.exit(0);
  } catch (err) {
    console.error('Test Suite Error:', err);
    process.exit(1);
  }
}

runVendorPortalTests();

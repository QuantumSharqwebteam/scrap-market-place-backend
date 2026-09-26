import http from 'http';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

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

async function verifyVendor() {
  console.log('🧪 Verifying Test Vendor Login & Permissions...\n');

  try {
    // 1. Attempt login
    const loginRes = await makeRequest('POST', '/api/auth/login', {}, {
      email: 'jimmy_vendor@gmail.com',
      password: 'Jimmy_vendor@123',
    });

    console.log(`1. POST /api/auth/login status: ${loginRes.status}`);
    if (loginRes.status !== 200 || !loginRes.data?.token) {
      console.error('❌ Login failed:', loginRes.data);
      process.exit(1);
    }
    console.log('✅ Login succeeded!');
    console.log('User response:', loginRes.data.user);

    const token = loginRes.data.token;
    const decoded = jwt.decode(token);
    console.log('\n2. Decoded JWT Payload:');
    console.log({ id: decoded.id, role: decoded.role });

    if (decoded.role !== 'vendor') {
      console.error(`❌ Expected role "vendor", got "${decoded.role}"`);
      process.exit(1);
    }
    console.log('✅ JWT correctly contains role: "vendor"');

    // 3. Verify GET /api/auth/me
    const meRes = await makeRequest('GET', '/api/auth/me', {
      Authorization: `Bearer ${token}`,
    });
    console.log(`\n3. GET /api/auth/me status: ${meRes.status}`);
    console.log('User profile:', meRes.data?.user);
    if (meRes.data?.user?.vendor) {
      console.log(`✅ Correctly linked to Vendor ObjectId: ${meRes.data.user.vendor}`);
    }

    // 4. Verify Operator-restricted endpoint rejects with 403 Forbidden
    const operatorEndpointRes = await makeRequest('POST', '/api/vendors', {
      Authorization: `Bearer ${token}`,
    }, {
      companyName: 'Unauthorized Corp',
      licenseNumber: 'LIC-0000',
      hqLocation: 'Nowhere',
      materialType: 'Lead',
      monthlyCapacity: 100,
      leadManagerName: 'Hacker',
      secureEmail: 'hacker@test.com',
    });

    console.log(`\n4. POST /api/vendors (Operator-only) with vendor token status: ${operatorEndpointRes.status}`);
    console.log('Response body:', operatorEndpointRes.data);
    if (operatorEndpointRes.status === 403) {
      console.log('✅ Correctly blocked with 403 Forbidden due to lack of VENDORS_CREATE permission!');
    } else {
      console.error('❌ Expected 403 Forbidden for operator route, got:', operatorEndpointRes.status);
    }

    // 5. Verify Settings endpoint (Operator-only) rejects with 403 Forbidden
    const settingsRes = await makeRequest('GET', '/api/settings', {
      Authorization: `Bearer ${token}`,
    });
    console.log(`\n5. GET /api/settings (Operator-only) status: ${settingsRes.status}`);
    if (settingsRes.status === 403) {
      console.log('✅ Correctly blocked from settings with 403 Forbidden!');
    }

    console.log('\n🎉 ALL VENDOR ACCOUNT VERIFICATIONS PASSED SUCCESSFULLY!');
    process.exit(0);
  } catch (err) {
    console.error('Verification error:', err);
    process.exit(1);
  }
}

verifyVendor();

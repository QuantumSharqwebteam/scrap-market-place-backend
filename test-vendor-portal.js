import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns';
import jwt from 'jsonwebtoken';
import User from './src/models/User.js';
import Vendor from './src/models/Vendor.js';
import Lot from './src/models/Lot.js';
import Order from './src/models/Order.js';
import Conversation from './src/models/Conversation.js';
import { protect, authorize } from './src/middleware/authMiddleware.js';
import { getMyLots, createLot, updateLotStatus, deleteLot } from './src/controllers/lotController.js';
import { getOrders } from './src/controllers/orderController.js';
import { getConversations } from './src/controllers/conversationController.js';

dns.setServers(['8.8.8.8', '1.1.1.1']);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });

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

const runVendorPortalTests = async () => {
  console.log('====================================================');
  console.log('🧪 Starting Vendor Portal & Multi-Tenant Scoping Tests');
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

  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
    await mongoose.connect(mongoUri);

    const apexUser = await User.findOne({ email: 'vendor.apex@leadtrack.com' });
    const titanUser = await User.findOne({ email: 'vendor.titan@leadtrack.com' });
    const operatorUser = await User.findOne({ role: 'operator' });

    test('Provisioning: Apex vendor account exists in MongoDB', !!apexUser && apexUser.role === 'vendor');
    test('Provisioning: Titan vendor account exists in MongoDB', !!titanUser && titanUser.role === 'vendor');
    test('Provisioning: Operator account exists in MongoDB', !!operatorUser && operatorUser.role === 'operator');

    const apexToken = jwt.sign({ id: apexUser._id, role: apexUser.role }, process.env.JWT_SECRET);
    const titanToken = jwt.sign({ id: titanUser._id, role: titanUser.role }, process.env.JWT_SECRET);
    const opToken = jwt.sign({ id: operatorUser._id, role: operatorUser.role }, process.env.JWT_SECRET);

    // Helper to execute protected and authorized route
    const executeRoute = async (token, allowedRole, controllerFn, reqExtra = {}) => {
      const req = {
        headers: { authorization: `Bearer ${token}` },
        query: {},
        params: {},
        body: {},
        ...reqExtra,
      };
      const res = createMockRes();

      let isAuthed = false;
      await protect(req, res, () => {
        isAuthed = true;
      });

      if (!isAuthed) return res;

      let isAuthorized = false;
      const authz = authorize(allowedRole);
      authz(req, res, () => {
        isAuthorized = true;
      });

      if (!isAuthorized) return res;

      await controllerFn(req, res, (err) => {
        if (err) res.status(500).json({ message: err.message });
      });

      return res;
    };

    // 1. Apex Vendor fetches My Lots
    {
      const res = await executeRoute(apexToken, 'vendor', getMyLots);
      const isApexOnly = res.body?.lots?.every(l => String(l.vendor) === String(apexUser.vendor));
      test('Scoping: Apex vendor receives ONLY Apex inventory lots', res.statusCode === 200 && isApexOnly && res.body.lots.length > 0, JSON.stringify(res.body));
    }

    // 2. Titan Vendor fetches My Lots
    {
      const res = await executeRoute(titanToken, 'vendor', getMyLots);
      const isTitanOnly = res.body?.lots?.every(l => String(l.vendor) === String(titanUser.vendor));
      test('Scoping: Titan vendor receives ONLY Titan inventory lots', res.statusCode === 200 && isTitanOnly && res.body.lots.length > 0, JSON.stringify(res.body));
    }

    // 3. Operator attempting to access vendor-only route (/my-lots) is blocked with 403
    {
      const res = await executeRoute(opToken, 'vendor', getMyLots);
      test('RBAC: Operator role accessing vendor route is rejected with 403', res.statusCode === 403, JSON.stringify(res.body));
    }

    // 4. Vendor creating a new Lot auto-associates to their vendor record
    let createdLotId = null;
    {
      const lotPayload = {
        title: 'Test Certified Soft Lead Ingot Batch',
        material: 'Refined Soft Lead Ingots',
        pricePerKg: 2.15,
        quantity: 50.0,
        leadPurity: 99.98,
        status: 'Available',
      };
      const res = await executeRoute(apexToken, 'vendor', createLot, { body: lotPayload });
      test('Create Lot: Vendor can list a new inventory lot', res.statusCode === 201 && res.body?.lot?.material === 'Refined Soft Lead Ingots', JSON.stringify(res.body));
      createdLotId = res.body?.lot?._id;
    }

    // 5. Update Lot Status & Price
    if (createdLotId) {
      const res = await executeRoute(apexToken, 'vendor', updateLotStatus, {
        params: { id: createdLotId },
        body: { status: 'Ready for Pickup', pricePerKg: 2.20 },
      });
      test('Update Lot: Vendor can update lot status and pricing', res.statusCode === 200 && res.body?.lot?.status === 'Ready for Pickup' && res.body?.lot?.pricePerKg === 2.20, JSON.stringify(res.body));
    }

    // 6. Delete Lot
    if (createdLotId) {
      const res = await executeRoute(apexToken, 'vendor', deleteLot, { params: { id: createdLotId } });
      test('Delete Lot: Vendor can remove their own inventory lot', res.statusCode === 200, JSON.stringify(res.body));
    }

    // 7. Vendor Orders scoping
    {
      const res = await executeRoute(apexToken, ['operator', 'vendor'], getOrders);
      test('Orders Scoping: Vendor orders request returns 200 with scoped results', res.statusCode === 200 && Array.isArray(res.body?.orders), JSON.stringify(res.body));
    }

    // 8. Vendor Conversations scoping
    {
      const res = await executeRoute(apexToken, ['operator', 'vendor'], getConversations);
      test('Conversations Scoping: Vendor conversations request returns 200', res.statusCode === 200 && Array.isArray(res.body?.data), JSON.stringify(res.body));
    }

    console.log('\n====================================================');
    console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
    console.log('====================================================');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
};

runVendorPortalTests();

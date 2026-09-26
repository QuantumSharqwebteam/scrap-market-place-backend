import jwt from 'jsonwebtoken';
import {
  ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasPermission,
  hasAllPermissions,
  hasAnyPermission,
} from './src/config/permissions.js';
import { protect, requirePermission, requireAnyPermission } from './src/middleware/authMiddleware.js';

process.env.JWT_SECRET = 'rbac_test_jwt_secret_marketplace_2026';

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

async function runRBACTests() {
  console.log('====================================================');
  console.log('🧪 Starting Extensible RBAC & Permission Test Suite');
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

  // 1. Config Unit Tests: Operator Permissions
  {
    test('Operator Config: Has VENDORS_CREATE permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.VENDORS_CREATE));
    test('Operator Config: Has VENDORS_READ permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.VENDORS_READ));
    test('Operator Config: Has VENDORS_DELETE permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.VENDORS_DELETE));
    test('Operator Config: Has ORDERS_CREATE permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.ORDERS_CREATE));
    test('Operator Config: Has LOTS_PLACE_OFFER permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.LOTS_PLACE_OFFER));
    test('Operator Config: Has SETTINGS_UPDATE permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.SETTINGS_UPDATE));
    test('Operator Config: Has SETTINGS_2FA_MANAGE permission', hasPermission(ROLES.OPERATOR, PERMISSIONS.SETTINGS_2FA_MANAGE));
  }

  // 2. Config Unit Tests: Vendor Permissions (Reserved & Scoped)
  {
    test('Vendor Config: Has ORDERS_READ permission', hasPermission(ROLES.VENDOR, PERMISSIONS.ORDERS_READ));
    test('Vendor Config: Has ORDERS_UPDATE_STATUS permission', hasPermission(ROLES.VENDOR, PERMISSIONS.ORDERS_UPDATE_STATUS));
    test('Vendor Config: Has LOTS_CREATE permission', hasPermission(ROLES.VENDOR, PERMISSIONS.LOTS_CREATE));
    test('Vendor Config: Does NOT have VENDORS_CREATE permission', !hasPermission(ROLES.VENDOR, PERMISSIONS.VENDORS_CREATE));
    test('Vendor Config: Does NOT have SETTINGS_UPDATE permission', !hasPermission(ROLES.VENDOR, PERMISSIONS.SETTINGS_UPDATE));
    test('Vendor Config: Does NOT have ORDERS_CREATE permission', !hasPermission(ROLES.VENDOR, PERMISSIONS.ORDERS_CREATE));
  }

  // 3. Config Unit Tests: Invalid / Empty Role Handling
  {
    test('Invalid Role: Empty role returns false for all permissions', !hasPermission('', PERMISSIONS.VENDORS_READ));
    test('Invalid Role: Null role returns false', !hasPermission(null, PERMISSIONS.VENDORS_READ));
    test('Invalid Role: Unknown role "guest" returns false', !hasPermission('guest', PERMISSIONS.VENDORS_READ));
  }

  // 4. Middleware Test: requirePermission with Operator User
  {
    const operatorUser = { _id: 'usr_op_99', role: 'operator', email: 'op@leadtrack.com' };
    const req = { user: operatorUser };
    const res = createMockRes();
    let nextCalled = false;

    const middleware = requirePermission(PERMISSIONS.VENDORS_CREATE);
    middleware(req, res, () => {
      nextCalled = true;
    });

    test('Middleware: Operator allowed for VENDORS_CREATE', nextCalled && res.statusCode === 200);
  }

  // 5. Middleware Test: requirePermission blocks Vendor from Operator-only action
  {
    const vendorUser = { _id: 'usr_ven_99', role: 'vendor', email: 'vendor@leadtrack.com' };
    const req = { user: vendorUser };
    const res = createMockRes();
    let nextCalled = false;

    const middleware = requirePermission(PERMISSIONS.VENDORS_CREATE);
    middleware(req, res, () => {
      nextCalled = true;
    });

    test('Middleware: Vendor blocked from VENDORS_CREATE with 403 Forbidden', !nextCalled && res.statusCode === 403, JSON.stringify(res.body));
  }

  // 6. Middleware Test: requirePermission blocks missing/unauthenticated user
  {
    const req = { user: null };
    const res = createMockRes();
    let nextCalled = false;

    const middleware = requirePermission(PERMISSIONS.ORDERS_READ);
    middleware(req, res, () => {
      nextCalled = true;
    });

    test('Middleware: Unauthenticated request rejected with 401', !nextCalled && res.statusCode === 401);
  }

  // 7. Middleware Test: requireAnyPermission allows if role has at least one
  {
    const vendorUser = { _id: 'usr_ven_99', role: 'vendor', email: 'vendor@leadtrack.com' };
    const req = { user: vendorUser };
    const res = createMockRes();
    let nextCalled = false;

    // Vendor has ORDERS_READ, but not VENDORS_CREATE
    const middleware = requireAnyPermission(PERMISSIONS.VENDORS_CREATE, PERMISSIONS.ORDERS_READ);
    middleware(req, res, () => {
      nextCalled = true;
    });

    test('Middleware: requireAnyPermission allows when role has one of the permissions', nextCalled && res.statusCode === 200);
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('✨ All RBAC & Extensible Permission tests passed perfectly!\n');
    process.exit(0);
  }
}

runRBACTests();

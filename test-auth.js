import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { register, login, getMe } from './src/controllers/authController.js';
import { protect, authorize } from './src/middleware/authMiddleware.js';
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

// In-memory User Mock Store
const inMemoryUsers = [];

const createQueryResult = (user) => {
  if (!user) return null;
  return {
    ...user,
    comparePassword: async (candidate) => await bcrypt.compare(candidate, user.password),
    toSafeObject: () => ({
      id: user._id,
      fullName: user.fullName,
      jobTitle: user.jobTitle,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }),
  };
};

const createQuery = (execFn) => {
  const promise = Promise.resolve().then(execFn);
  promise.select = () => Promise.resolve().then(execFn);
  return promise;
};

User.findOne = (query) => {
  return createQuery(() => {
    if (query.email) {
      const u = inMemoryUsers.find((user) => user.email === query.email.toLowerCase());
      return createQueryResult(u);
    }
    return null;
  });
};

User.findById = (id) => {
  return createQuery(() => {
    const u = inMemoryUsers.find((user) => String(user._id) === String(id));
    return createQueryResult(u);
  });
};

User.create = async (doc) => {
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(doc.password, salt);
  const newUser = {
    _id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    fullName: doc.fullName,
    jobTitle: doc.jobTitle,
    email: doc.email.toLowerCase(),
    password: hashedPassword,
    role: doc.role.toLowerCase(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  inMemoryUsers.push(newUser);
  return createQueryResult(newUser);
};

async function runAuthTests() {
  console.log('====================================================');
  console.log('🧪 Starting Authentication & RBAC Test Suite');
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

  // --- 1. Missing Required Fields in Registration ---
  {
    const req = {
      body: {
        fullName: 'Marcus Chen',
        // missing jobTitle
        email: 'marcus@leadtrack.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'operator',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    test(
      'Register: Missing required field rejected with 400',
      res.statusCode === 400 && res.body?.message?.includes('All fields are required'),
      JSON.stringify(res.body)
    );
  }

  // --- 2. Invalid Email Format ---
  {
    const req = {
      body: {
        fullName: 'Marcus Chen',
        jobTitle: 'Plant Operator',
        email: 'invalid-email-format',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'operator',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    test(
      'Register: Invalid email format rejected with 400',
      res.statusCode === 400 && res.body?.message?.includes('valid email address'),
      JSON.stringify(res.body)
    );
  }

  // --- 3. Passwords Mismatch ---
  {
    const req = {
      body: {
        fullName: 'Marcus Chen',
        jobTitle: 'Plant Operator',
        email: 'marcus@leadtrack.com',
        password: 'Password123!',
        confirmPassword: 'DifferentPassword123!',
        role: 'operator',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    test(
      'Register: Password mismatch rejected with 400',
      res.statusCode === 400 && res.body?.message?.includes('Passwords do not match'),
      JSON.stringify(res.body)
    );
  }

  // --- 4. Invalid Role ---
  {
    const req = {
      body: {
        fullName: 'Marcus Chen',
        jobTitle: 'Plant Operator',
        email: 'marcus@leadtrack.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'admin_invalid_role',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    test(
      'Register: Invalid role rejected with 400',
      res.statusCode === 400 && res.body?.message?.includes('Role must be either "operator" or "vendor"'),
      JSON.stringify(res.body)
    );
  }

  // --- 5. Weak Passwords ---
  {
    const weakPasswords = [
      'short1!', // < 8 chars
      'alllowercase123!', // no uppercase
      'NoNumberInThis!', // no number
      'NoSymbol12345', // no symbol
    ];

    for (const weakPw of weakPasswords) {
      const req = {
        body: {
          fullName: 'Marcus Chen',
          jobTitle: 'Plant Operator',
          email: 'marcus@leadtrack.com',
          password: weakPw,
          confirmPassword: weakPw,
          role: 'operator',
        },
      };
      const res = createMockRes();
      await register(req, res, () => {});
      test(
        `Register: Weak password "${weakPw}" rejected with 400`,
        res.statusCode === 400 && res.body?.message?.includes('Password must be at least 8 characters'),
        JSON.stringify(res.body)
      );
    }
  }

  // --- 6. Successful Operator Registration ---
  let operatorToken = null;
  {
    const req = {
      body: {
        fullName: 'Marcus Chen',
        jobTitle: 'Senior Plant Operator',
        email: 'marcus@leadtrack.com',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        role: 'Operator', // test case-insensitivity
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    operatorToken = res.body?.token;
    test(
      'Register: Successful Operator registration returns 201 with JWT token and safe user (no password)',
      res.statusCode === 201 &&
        res.body?.success === true &&
        Boolean(res.body?.token) &&
        res.body?.user?.email === 'marcus@leadtrack.com' &&
        res.body?.user?.role === 'operator' &&
        res.body?.user?.password === undefined,
      JSON.stringify(res.body)
    );
  }

  // --- 7. Duplicate Email Registration ---
  {
    const req = {
      body: {
        fullName: 'Marcus Duplicate',
        jobTitle: 'Plant Operator',
        email: 'MARCUS@leadtrack.com', // test case-insensitive duplicate check
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        role: 'operator',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    test(
      'Register: Duplicate email rejected with 409 Conflict',
      res.statusCode === 409 && res.body?.message?.includes('already exists'),
      JSON.stringify(res.body)
    );
  }

  // --- 8. Successful Vendor Registration ---
  let vendorToken = null;
  {
    const req = {
      body: {
        fullName: 'Sarah Supplier',
        jobTitle: 'Logistics Director',
        email: 'sarah@globalmetals.com',
        password: 'VendorSecurePass2026$',
        confirmPassword: 'VendorSecurePass2026$',
        role: 'VENDOR',
      },
    };
    const res = createMockRes();
    await register(req, res, () => {});
    vendorToken = res.body?.token;
    test(
      'Register: Successful Vendor registration returns 201 with JWT and role "vendor"',
      res.statusCode === 201 &&
        res.body?.user?.role === 'vendor' &&
        res.body?.user?.password === undefined,
      JSON.stringify(res.body)
    );
  }

  // --- 9. Login with Nonexistent Email ---
  {
    const req = {
      body: {
        email: 'unknown@marketplace.com',
        password: 'AnyPassword123!',
      },
    };
    const res = createMockRes();
    await login(req, res, () => {});
    test(
      'Login: Nonexistent email rejected with 401 and generic message',
      res.statusCode === 401 && res.body?.message === 'Invalid email or password',
      JSON.stringify(res.body)
    );
  }

  // --- 10. Login with Wrong Password ---
  {
    const req = {
      body: {
        email: 'marcus@leadtrack.com',
        password: 'WrongPassword999!',
      },
    };
    const res = createMockRes();
    await login(req, res, () => {});
    test(
      'Login: Wrong password rejected with 401 and generic message',
      res.statusCode === 401 && res.body?.message === 'Invalid email or password',
      JSON.stringify(res.body)
    );
  }

  // --- 11. Login with Mismatched Role/Portal ---
  {
    const req = {
      body: {
        email: 'marcus@leadtrack.com', // registered as operator
        password: 'StrongPassword123!',
        portal: 'VENDOR', // attempting to login via Vendor portal
      },
    };
    const res = createMockRes();
    await login(req, res, () => {});
    test(
      'Login: Mismatched portal rejected with 403 and helpful guidance',
      res.statusCode === 403 &&
        res.body?.message?.includes('This account is not registered as vendor. Please select the correct portal.'),
      JSON.stringify(res.body)
    );
  }

  // --- 12. Successful Login with Correct Credentials ---
  {
    const req = {
      body: {
        email: 'marcus@leadtrack.com',
        password: 'StrongPassword123!',
        portal: 'OPERATOR',
      },
    };
    const res = createMockRes();
    await login(req, res, () => {});
    test(
      'Login: Successful Operator login returns 200 with JWT and safe user object',
      res.statusCode === 200 &&
        Boolean(res.body?.token) &&
        res.body?.user?.email === 'marcus@leadtrack.com' &&
        res.body?.user?.role === 'operator' &&
        res.body?.user?.password === undefined,
      JSON.stringify(res.body)
    );
  }

  // --- 13. Protected Route (GET /api/auth/me) with Valid Token ---
  {
    const req = {
      headers: {
        authorization: `Bearer ${operatorToken}`,
      },
    };
    const res = createMockRes();
    let nextCalled = false;
    await protect(req, res, () => {
      nextCalled = true;
    });

    test('Middleware protect: Passes valid token and populates req.user', nextCalled && req.user?.email === 'marcus@leadtrack.com');

    const meRes = createMockRes();
    await getMe(req, meRes, () => {});
    test(
      'GET /api/auth/me: Returns current authenticated user profile',
      meRes.statusCode === 200 && meRes.body?.user?.email === 'marcus@leadtrack.com',
      JSON.stringify(meRes.body)
    );
  }

  // --- 14. Protected Route without Token ---
  {
    const req = { headers: {} };
    const res = createMockRes();
    let nextCalled = false;
    await protect(req, res, () => {
      nextCalled = true;
    });
    test(
      'Middleware protect: Missing token rejected with 401',
      !nextCalled && res.statusCode === 401 && res.body?.message?.includes('no token provided'),
      JSON.stringify(res.body)
    );
  }

  // --- 15. Protected Route with Invalid Token ---
  {
    const req = {
      headers: {
        authorization: 'Bearer invalid.jwt.token.string',
      },
    };
    const res = createMockRes();
    let nextCalled = false;
    await protect(req, res, () => {
      nextCalled = true;
    });
    test(
      'Middleware protect: Invalid token rejected with 401',
      !nextCalled && res.statusCode === 401 && res.body?.message?.includes('invalid token'),
      JSON.stringify(res.body)
    );
  }

  // --- 16. Role Authorization: Operator Accessing Operator Resource ---
  {
    const req = {
      user: { role: 'operator' },
    };
    const res = createMockRes();
    let nextCalled = false;
    const operatorOnlyMiddleware = authorize('operator');
    operatorOnlyMiddleware(req, res, () => {
      nextCalled = true;
    });
    test('Middleware authorize: Operator accessing operator route is allowed', nextCalled);
  }

  // --- 17. Role Authorization: Vendor Accessing Operator Resource ---
  {
    const req = {
      user: { role: 'vendor' },
    };
    const res = createMockRes();
    let nextCalled = false;
    const operatorOnlyMiddleware = authorize('operator');
    operatorOnlyMiddleware(req, res, () => {
      nextCalled = true;
    });
    test(
      'Middleware authorize: Vendor accessing operator route is rejected with 403 Forbidden',
      !nextCalled && res.statusCode === 403 && res.body?.message?.includes('Forbidden'),
      JSON.stringify(res.body)
    );
  }

  // --- 18. Role Authorization: Operator Accessing Vendor Resource ---
  {
    const req = {
      user: { role: 'operator' },
    };
    const res = createMockRes();
    let nextCalled = false;
    const vendorOnlyMiddleware = authorize('vendor');
    vendorOnlyMiddleware(req, res, () => {
      nextCalled = true;
    });
    test(
      'Middleware authorize: Operator accessing vendor route is rejected with 403 Forbidden',
      !nextCalled && res.statusCode === 403 && res.body?.message?.includes('Forbidden'),
      JSON.stringify(res.body)
    );
  }

  // --- 19. Role Authorization: Reusable Multi-Role Allowed ---
  {
    const req1 = { user: { role: 'operator' } };
    const req2 = { user: { role: 'vendor' } };
    const multiRoleMiddleware = authorize('operator', 'vendor');

    let next1 = false;
    let next2 = false;
    multiRoleMiddleware(req1, createMockRes(), () => {
      next1 = true;
    });
    multiRoleMiddleware(req2, createMockRes(), () => {
      next2 = true;
    });

    test('Middleware authorize: Multi-role support allows both operator and vendor', next1 && next2);
  }

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('\n✨ All authentication and authorization checks passed perfectly!\n');
    process.exit(0);
  }
}

runAuthTests();

import { getAllowedOrigins, isOriginAllowed, corsOptions, socketCorsOptions } from './src/config/cors.js';

let passed = 0;
let failed = 0;
const assert = (condition, name) => {
  if (condition) {
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${name}`);
    failed++;
  }
};

const decide = (options, origin) => {
  let allowed;
  options.origin(origin, (err, ok) => {
    allowed = !err && ok;
  });
  return allowed;
};

console.log('\n🧪 CORS Allow-list Test Suite\n');

const AMPLIFY = 'https://main.d3md40xvmdl9r9.amplifyapp.com';

// Production: only what the environment lists
process.env.NODE_ENV = 'production';
process.env.CLIENT_URL = `${AMPLIFY}/, https://www.example.com`;
delete process.env.FRONTEND_URL;
assert(
  getAllowedOrigins().join('|') === `${AMPLIFY}|https://www.example.com`,
  'CLIENT_URL accepts a comma-separated list; spaces and trailing slashes are ignored'
);
assert(isOriginAllowed(AMPLIFY) && isOriginAllowed(`${AMPLIFY}/`), 'The deployed Amplify origin is allowed');
assert(!isOriginAllowed('http://localhost:5173'), 'Localhost is not allowed in production');
assert(!isOriginAllowed('https://evil.amplifyapp.com') && !isOriginAllowed('https://example.org'), 'Other origins, including other Amplify apps, are blocked');
assert(isOriginAllowed(undefined), 'Requests without an Origin header (curl, server-to-server) are allowed');
assert(decide(corsOptions, AMPLIFY) === true && decide(corsOptions, 'https://example.org') === false, 'REST CORS middleware decides from the allow-list (blocked origins get no CORS headers, not a 500)');
assert(decide(socketCorsOptions, AMPLIFY) === true && decide(socketCorsOptions, 'https://example.org') === false, 'Socket.io uses the same allow-list');
assert(corsOptions.credentials === true && corsOptions.allowedHeaders.includes('Authorization') && corsOptions.allowedHeaders.includes('X-Requested-With'), 'Credentials and the Authorization header are allowed');

// The deployed frontend works even when no CLIENT_URL is configured
delete process.env.CLIENT_URL;
delete process.env.FRONTEND_URL;
assert(isOriginAllowed(AMPLIFY) && !isOriginAllowed('https://example.org'), 'Deployed frontend origin is allowed without CLIENT_URL; others stay blocked');
process.env.CLIENT_URL = `${AMPLIFY}/, https://www.example.com`;

// FRONTEND_URL works too
process.env.FRONTEND_URL = 'https://app.example.com';
assert(isOriginAllowed('https://app.example.com'), 'FRONTEND_URL is also honoured');

// Development: localhost is added automatically
process.env.NODE_ENV = 'development';
delete process.env.CLIENT_URL;
delete process.env.FRONTEND_URL;
assert(isOriginAllowed('http://localhost:5173') && isOriginAllowed('http://localhost:3000'), 'Local dev origins are allowed outside production');

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

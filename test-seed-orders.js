import mongoose from 'mongoose';
import Order from './src/models/Order.js';
import { buildOrderSpecs, SEED_TAG } from './src/scripts/seedOrders.js';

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

const operatorId = new mongoose.Types.ObjectId();
const vendorIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const now = new Date('2026-10-01T12:00:00Z');

console.log('\n🧪 Seed Orders Test Suite\n');

const specs = buildOrderSpecs({ operatorId, vendorIds, buyerName: 'Test Operator', now });

assert(specs.length === 30, 'Builds 30 orders');
assert(
  specs[0].orderId === '#ORD-1001' && specs[29].orderId === '#ORD-1030' && new Set(specs.map((s) => s.orderId)).size === 30,
  'Order IDs run #ORD-1001 to #ORD-1030 and are unique'
);

const invalid = specs
  .map((s) => ({ s, err: new Order(s).validateSync() }))
  .filter(({ err }) => err);
assert(invalid.length === 0, `Every order passes the Order schema validation${invalid[0] ? ` (${invalid[0].err.message})` : ''}`);

const byStatus = specs.reduce((acc, s) => ({ ...acc, [s.status]: (acc[s.status] || 0) + 1 }), {});
assert(
  Object.keys(byStatus).sort().join(',') === 'Awaiting Docs,Delivered,Dispatched,On the Way,Processing',
  'Statuses are varied across Processing, In Transit (On the Way), Awaiting Docs, Pickup Scheduled (Dispatched) and Delivered'
);
const active = specs.filter((s) => s.status !== 'Delivered').length;
assert(active === 26, 'Most orders (26) are active so the dashboard table spans several pages');

assert(
  specs.every((s) => String(s.operator) === String(operatorId) && vendorIds.some((v) => String(v) === String(s.vendor))),
  "All orders belong to the operator and are spread over the operator's own vendors"
);
assert(
  new Set(specs.map((s) => String(s.vendor))).size === vendorIds.length,
  'Vendors are assigned round-robin'
);
assert(
  specs.every((s) => s.notes.startsWith(SEED_TAG)),
  'Every order carries the seed tag (used by --clean and re-runs)'
);
assert(
  specs.every((s) => s.value > 0 && s.value / (s.quantity * 1000) >= 1.5 && s.value / (s.quantity * 1000) <= 2.5),
  'Order values are realistic ($1.50-$2.50 per kg of the ordered quantity)'
);
assert(
  specs.every((s) => s.createdAt < now) && new Set(specs.map((s) => s.createdAt.getTime())).size === 30,
  'Created dates are staggered in the past'
);
assert(
  specs.some((s) => s.expectedDate.toISOString().startsWith('2026-09-26')) &&
    specs.some((s) => s.expectedDate.toISOString().startsWith('2026-10-12')),
  'Expected delivery dates span Sep 26 - Oct 12, 2026 and beyond'
);

const delivered = specs.filter((s) => s.status === 'Delivered');
const inTransit = specs.filter((s) => s.status === 'On the Way');
const processing = specs.filter((s) => s.status === 'Processing');
assert(
  delivered.every((s) => s.deliveredAt && s.inTransitAt && s.pickupScheduledAt && s.purityVerifiedAt),
  'Delivered orders have a full logistics timeline'
);
assert(
  inTransit.every((s) => s.inTransitAt && s.currentLocation && !s.deliveredAt),
  'In-transit orders have a location and no delivery date'
);
assert(
  processing.every((s) => !s.pickupScheduledAt && !s.inTransitAt && !s.deliveredAt),
  'Processing orders have no pickup/transit/delivery timestamps'
);

let threw = false;
try {
  buildOrderSpecs({ operatorId, vendorIds: [] });
} catch {
  threw = true;
}
assert(threw, 'Refuses to build orders without any vendor');

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

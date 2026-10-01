import mongoose from 'mongoose';
import Order from './src/models/Order.js';
import { buildOrderSpecs, buildOpenRequestSpecs, SEED_TAG } from './src/scripts/seedOrders.js';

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

const allSpecs = buildOrderSpecs({ operatorId, vendorIds, buyerName: 'Test Operator', now });
// The first 30 are the recent / active orders; the rest are older purchase history
const specs = allSpecs.slice(0, 30);
const history = allSpecs.slice(30);

assert(allSpecs.length === 60 && specs.length === 30 && history.length === 30, 'Builds 60 orders: 30 recent plus 30 historical');
assert(
  allSpecs[0].orderId === '#ORD-1001' && allSpecs[59].orderId === '#ORD-1060' && new Set(allSpecs.map((s) => s.orderId)).size === 60,
  'Order IDs run #ORD-1001 to #ORD-1060 and are unique'
);

const invalid = allSpecs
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
  specs.every((s) => s.value > 0 && s.value / (s.quantity * 1000) >= 130 && s.value / (s.quantity * 1000) <= 220),
  'Order values are realistic (₹130-₹220 per kg of the ordered quantity)'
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

// Historical orders for the Purchase History page
{
  const years = new Set(history.map((s) => s.createdAt.getUTCFullYear()));
  const hByStatus = history.reduce((acc, s) => ({ ...acc, [s.status]: (acc[s.status] || 0) + 1 }), {});
  assert(
    [2023, 2024, 2025, 2026].every((y) => years.has(y)) && history.every((s) => s.createdAt < now),
    'Historical orders are dated across 2023 - 2026'
  );
  assert(
    hByStatus.Completed >= 10 && hByStatus.Delivered >= 1 && hByStatus.Cancelled >= 3 && hByStatus['On the Way'] >= 1 && hByStatus.Dispatched >= 1,
    'Historical orders include completed, cancelled, on-the-way and dispatched orders'
  );
  const cancelled = history.filter((s) => s.status === 'Cancelled');
  const completed = history.filter((s) => s.status === 'Completed');
  assert(
    cancelled.every((s) => !s.deliveredAt && !s.inTransitAt && !s.carrierName) &&
      completed.every((s) => s.deliveredAt && s.inTransitAt && s.purityVerifiedAt),
    'Cancelled orders stop before dispatch; completed orders have a full logistics timeline'
  );
  assert(
    history.every((s) => s.purity > 90 && s.purity <= 100) && new Set(history.map((s) => String(s.vendor))).size === vendorIds.length,
    'Historical orders carry realistic purity scores and are spread over the vendors'
  );
}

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

// Detail page data: specifications, timeline, terms and buyer details
assert(
  allSpecs.every((s) => s.specifications.length === 4 && s.specifications.every((x) => x.requirement && x.targetMetric && x.tolerance)),
  'Every order has four complete specification rows'
);
assert(allSpecs.every((s) => s.timeline.length === 3 && s.timeline.every((t) => t.title && t.date && ['completed', 'current', 'upcoming'].includes(t.status))), 'Every order has a three-step timeline with valid states');
assert(
  allSpecs.filter((s) => s.status === 'Delivered' || s.status === 'Completed').every((s) => s.timeline.every((t) => t.status === 'completed')),
  'Delivered and completed orders have every milestone completed'
);
assert(allSpecs.filter((s) => s.status === 'On the Way').every((s) => s.timeline[0].status === 'completed' && s.timeline[1].status === 'current'), 'In-transit orders are at the quality-check step');
assert(allSpecs.every((s) => s.paymentTerms) && allSpecs.filter((s) => s.status === 'Processing').every((s) => s.offerExpiresAt > s.createdAt), 'Orders carry payment terms; open ones carry an expiry');
assert(allSpecs.every((s) => s.buyerProfile.name === 'Test Operator' && s.buyerProfile.hq && s.buyerProfile.bio), 'Orders carry the buyer details');
const enrichedDoc = new Order(allSpecs[0]);
assert(!enrichedDoc.validateSync(), 'Enriched orders pass schema validation');

// Open requests for testing the vendor's Approve / Counter / Decline actions
const openRequests = buildOpenRequestSpecs(allSpecs);
assert(openRequests.length === 3 && openRequests.every((r) => allSpecs.find((o) => o.orderId === r.orderId).status === 'Processing'), 'Three Processing orders get an open request');
assert(openRequests.every((r) => r.bid.status === 'pending' && r.bid.currentTurn === 'vendor' && r.bid.isSeedData === true), 'Open requests are pending, waiting on the vendor, and flagged as seed data');
assert(
  openRequests.every((r) => {
    const o = allSpecs.find((x) => x.orderId === r.orderId);
    return String(r.bid.vendor) === String(o.vendor) && r.bid.quantityMT === o.quantity && r.bid.amount === o.value && r.bid.material === o.commodity;
  }),
  'Each open request mirrors its order (vendor, material, quantity, total)'
);
assert(openRequests.every((r) => r.bid.notes.startsWith(SEED_TAG)), 'Open requests carry the seed tag used by --clean');

let threw = false;
try {
  buildOrderSpecs({ operatorId, vendorIds: [] });
} catch {
  threw = true;
}
assert(threw, 'Refuses to build orders without any vendor');

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

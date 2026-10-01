import { buildOrderManifest } from './src/utils/orderManifest.js';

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

console.log('\n🧪 Order Manifest Test Suite\n');

const t = (iso) => new Date(iso);
const baseOrder = {
  orderId: '#ORD-4402',
  commodity: 'Lead-Acid Batteries',
  quantity: 22,
  unit: 'MT',
  purity: 94.1,
  status: 'Processing',
  createdAt: t('2026-05-12T08:00:00Z'),
  vendor: { companyName: 'Apex Recovery Co.', location: 'Detroit, MI' },
  operator: { fullName: 'Test Operator' },
  expectedDate: t('2026-05-21T09:00:00Z'),
};

const states = (m) => m.chainOfCustody.map((s) => s.state).join(',');

// Processing: only the first step is done, the next one is active, the rest are pending
{
  const m = buildOrderManifest({ order: baseOrder, destinationFacilityName: 'LeadCycle Refining Plant #4' });
  assert(states(m) === 'completed,active,pending,pending,pending', 'Processing order: timeline stops at the current stage, future stages pending');
  assert(m.route.origin === 'Detroit, MI' && m.route.destination === 'LeadCycle Refining Plant #4', 'Origin comes from the vendor, destination from the operator facility');
  assert(m.route.progress === 0, 'Route progress is 0 before anything has shipped');
}

// In transit
{
  const order = {
    ...baseOrder,
    status: 'On the Way',
    purityVerifiedAt: t('2026-05-13T10:00:00Z'),
    pickupScheduledAt: t('2026-05-13T12:00:00Z'),
    pickupDate: t('2026-05-14T08:30:00Z'),
    inTransitAt: t('2026-05-14T09:00:00Z'),
    currentLocation: 'Interstate 80 East, OH',
    carrierName: 'Global Logistics Corp.',
    driverName: 'Marcus V.',
    vehicleId: 'LC-9042',
  };
  const m = buildOrderManifest({ order });
  assert(states(m) === 'completed,completed,completed,completed,active', 'In-transit order: four steps completed, delivery is the active step');
  assert(
    m.carrierLogistics.assigned && m.carrierLogistics.driverName === 'Marcus V.' && m.carrierLogistics.vehicleId === 'LC-9042',
    'Carrier, driver and vehicle come from the order'
  );
  assert(m.chainOfCustody[3].location === 'Interstate 80 East, OH' && m.route.currentLocation === 'Interstate 80 East, OH', 'Current location shown on the in-transit step and the live feed');
  assert(m.route.progress === 75 && m.route.delivered === false, 'Route progress reflects completed steps');
}

// Delivered: everything completed, even when old records are missing timestamps
{
  const m = buildOrderManifest({ order: { ...baseOrder, status: 'Delivered', deliveredAt: t('2026-05-21T10:00:00Z') } });
  assert(states(m) === 'completed,completed,completed,completed,completed', 'Delivered order: every step completed');
  assert(m.route.progress === 100 && m.milestone.delivered === true && m.milestone.deliveredAt, 'Delivered order: route and milestone show completed delivery');
}

// Cancelled: no active step
{
  const m = buildOrderManifest({ order: { ...baseOrder, status: 'Cancelled' } });
  assert(states(m) === 'completed,pending,pending,pending,pending', 'Cancelled order: no step is active');
}

// Specs: stored values win over the lot; the lot fills the gaps; nothing is invented
{
  const lot = { lotId: 'LOT-123', grade: 'Grade A Industrial', packagingType: 'Steel Strapped Bundles', packagingDetails: ['Shrink-wrapped pallets'], location: 'Toledo, OH' };
  const fromLot = buildOrderManifest({ order: baseOrder, lot });
  assert(
    fromLot.specs.batchId === 'LOT-123' && fromLot.specs.grade === 'Grade A Industrial' && fromLot.specs.packingDetails.includes('Steel Strapped Bundles'),
    'Batch ID, grade and packing fall back to the lot the order was placed on'
  );
  const stored = buildOrderManifest({ order: { ...baseOrder, batchId: 'LT-BAT-9021', grade: 'Industrial', packingDetails: 'Pallets' }, lot });
  assert(stored.specs.batchId === 'LT-BAT-9021' && stored.specs.grade === 'Industrial' && stored.specs.packingDetails === 'Pallets', 'Values stored on the order take priority');

  const bare = buildOrderManifest({ order: { ...baseOrder, vendor: undefined } });
  assert(
    bare.specs.batchId === '' && bare.specs.grade === '' && bare.carrierLogistics.assigned === false && bare.route.destination === '' && bare.milestone.destinationAddress === '',
    'Missing data is returned empty (the UI shows an empty state), never made up'
  );
}

// Arrival window
{
  const m = buildOrderManifest({ order: { ...baseOrder, arrivalWindowStart: t('2026-05-21T09:00:00Z'), arrivalWindowEnd: t('2026-05-21T11:30:00Z') } });
  assert(m.milestone.estimatedArrivalStart && m.milestone.estimatedArrivalEnd, 'Arrival window comes from the order');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

import mongoose from 'mongoose';
import Order from './src/models/Order.js';
import { getPurchaseHistory } from './src/controllers/purchaseHistoryController.js';
import { buildPurchaseHistoryFilter, getStatusLabel, parsePaging } from './src/utils/purchaseHistory.js';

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

const createMockRes = () => ({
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
});

console.log('\n🧪 Purchase History Test Suite\n');

const operatorId = new mongoose.Types.ObjectId();
const vendorId = new mongoose.Types.ObjectId();

// ---- helpers ----
{
  assert(
    getStatusLabel('Delivered') === 'COMPLETED' && getStatusLabel('Completed') === 'COMPLETED' &&
      getStatusLabel('On the Way') === 'ON THE WAY' && getStatusLabel('Dispatched') === 'DISPATCHED' &&
      getStatusLabel('Cancelled') === 'CANCELLED',
    'Order statuses map to the purchase history labels'
  );
  const p = parsePaging({ page: '0', limit: '9999' });
  assert(p.page === 1 && p.limit === 100 && parsePaging({}).limit === 10, 'Paging defaults to page 1 / 10 per page and is clamped');

  const { filter } = buildPurchaseHistoryFilter({
    operatorId, status: 'completed', vendorId: String(vendorId), startDate: '2024-01-01', endDate: '2024-12-31',
  });
  assert(
    String(filter.operator) === String(operatorId) && filter.status.$in.includes('Delivered') && filter.status.$in.includes('Completed') &&
      String(filter.vendor) === String(vendorId) &&
      filter.createdAt.$gte.toISOString() === '2024-01-01T00:00:00.000Z' && filter.createdAt.$lte.toISOString() === '2024-12-31T23:59:59.999Z',
    'Filter is scoped to the operator and applies status, vendor and date range'
  );
  assert(!buildPurchaseHistoryFilter({ operatorId, status: 'all' }).filter.status, 'Status "all" adds no status filter');
  assert(
    buildPurchaseHistoryFilter({ operatorId, status: 'bogus' }).error &&
      buildPurchaseHistoryFilter({ operatorId, vendorId: 'nope' }).error &&
      buildPurchaseHistoryFilter({ operatorId, startDate: '2025-02-01', endDate: '2025-01-01' }).error &&
      buildPurchaseHistoryFilter({ operatorId, startDate: 'garbage' }).error,
    'Invalid status, vendor or dates are reported'
  );
}

// ---- controller (Order mocked) ----
let captured = {};
const sampleOrders = [
  {
    _id: new mongoose.Types.ObjectId(), orderId: '#ORD-4402', createdAt: new Date('2023-10-24T10:00:00Z'), commodity: 'Mixed VRLA Batteries',
    quantity: 24.5, unit: 'MT', purity: 98.2, vendor: { companyName: 'Standard Lead Corp' }, value: 42500, currency: 'USD',
    status: 'Delivered', manifestDocUrl: 'https://example.com/manifest.pdf',
  },
];
Order.find = (filter) => {
  captured.filter = filter;
  const chain = {
    populate: () => chain,
    sort: (s) => { captured.sort = s; return chain; },
    skip: (n) => { captured.skip = n; return chain; },
    limit: (n) => { captured.limit = n; return chain; },
    lean: async () => sampleOrders,
  };
  return chain;
};
Order.aggregate = async (pipeline) => {
  captured.pipeline = pipeline;
  return [{ _id: null, totalOrders: 402, totalSpend: 1240000, materialsProcuredMT: 2850 }];
};

const call = async (req) => {
  captured = {};
  const res = createMockRes();
  await getPurchaseHistory({ user: { _id: operatorId, role: 'operator' }, query: {}, ...req }, res, (err) => err && console.error(err));
  return res;
};

{
  const res = await call({ query: { page: '3', limit: '10', status: 'completed' } });
  assert(
    res.statusCode === 200 && res.body.metrics.totalOrders === 402 && res.body.metrics.totalSpend === 1240000 && res.body.metrics.materialsProcuredMT === 2850,
    'Returns summary metrics (orders, spend, materials procured)'
  );
  assert(
    res.body.pagination.totalPages === 41 && res.body.pagination.currentPage === 3 && res.body.pagination.pageSize === 10 && res.body.pagination.totalOrders === 402,
    'Pagination: 402 orders at 10 per page is 41 pages'
  );
  assert(captured.skip === 20 && captured.limit === 10 && captured.sort.createdAt === -1, 'Page 3 skips 20 rows, newest first');
  assert(String(captured.pipeline[0].$match.operator) === String(operatorId), 'Metrics are calculated only from the operator\'s own orders');
  const o = res.body.orders[0];
  assert(
    o.orderId === '#ORD-4402' && o.date === '2023-10-24' && o.materialType === 'Mixed VRLA Batteries' && o.quantityMT === 24.5 && o.purity === 98.2 &&
      o.vendorName === 'Standard Lead Corp' && o.valueINR === 42500 && o.status === 'COMPLETED' && o.documentUrl.endsWith('manifest.pdf'),
    'Each order has date, material, quantity, purity, vendor, value, status and document link'
  );
}

// Empty history
{
  Order.aggregate = async () => [];
  sampleOrders.length = 0;
  const res = await call({});
  assert(
    res.statusCode === 200 && res.body.metrics.totalOrders === 0 && res.body.metrics.totalSpend === 0 && res.body.orders.length === 0 && res.body.pagination.totalPages === 1,
    'No orders: zero metrics, empty list and a single page'
  );
}

// Errors and scoping
{
  const bad = await call({ query: { status: 'bogus' } });
  assert(bad.statusCode === 400, 'Invalid filters return 400');
  const vendorRes = await call({ user: { _id: operatorId, role: 'vendor' } });
  assert(vendorRes.statusCode === 403, 'Vendor accounts cannot read an operator purchase history (403)');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

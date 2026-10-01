import mongoose from 'mongoose';
import Lot from './src/models/Lot.js';
import Order from './src/models/Order.js';
import Bid from './src/models/Bid.js';
import Conversation from './src/models/Conversation.js';
import { getVendorOrderDetail, respondToOrderApproval } from './src/controllers/vendorPortalController.js';

process.env.NODE_ENV = 'test';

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

const chain = (value) => {
  const q = { populate: () => q, select: () => q, lean: () => q, sort: () => q, then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};
const oid = () => new mongoose.Types.ObjectId();

console.log('\n🧪 Vendor Order Detail Test Suite\n');

const vendorId = oid();
const otherVendorId = oid();
const operator = { _id: oid(), fullName: 'Asha Rao', email: 'asha@example.com', createdAt: new Date('2022-03-10') };

const lot = { _id: oid(), lotId: '#LOT-9', material: 'Lead Ingots', leadPurity: 99.9, packagingType: 'Stackable Ingots', packagingDetails: ['ISPM 15'], location: 'Pune Yard', quantity: 300, shippingTerms: {} };
const otherLots = [{ pricePerKg: 100 }, { pricePerKg: 120 }];

const openBid = { _id: oid(), vendor: vendorId, operator, lot: lot._id, lotId: '#LOT-9', material: 'Lead Ingots', quantityMT: 100, unitPricePerKg: 121, amount: 12100000, status: 'pending', currentTurn: 'vendor', createdAt: new Date() };
const counteredBid = { ...openBid, _id: oid(), status: 'countered', currentTurn: 'operator' };
const order = {
  _id: oid(), orderId: '#ORD-1', vendor: vendorId, operator, commodity: 'Lead Ingots', quantity: 100, value: 12100000, currency: 'INR', status: 'Processing',
  createdAt: new Date(), pickupDate: new Date('2026-11-12'), originFacility: 'Pune Yard', carrierName: 'Northline', expectedDate: new Date('2026-11-19'), destinationFacilityName: 'Detroit Dock',
  bid: openBid,
};
const history = [{ status: 'Completed', quantity: 10 }, { status: 'Delivered', quantity: 20 }, { status: 'Cancelled', quantity: 5 }, { status: 'Processing', quantity: 100 }];

Order.findOne = ({ _id, vendor }) => chain(String(_id) === String(order._id) && String(vendor) === String(vendorId) ? order : null);
Bid.findOne = ({ _id, vendor }) => chain([openBid, counteredBid].find((b) => String(b._id) === String(_id) && String(vendor) === String(vendorId)) || null);
Lot.findOne = () => chain(lot);
Lot.find = (query) => chain(query.pricePerKg ? otherLots : [{ quantity: 300, location: 'Pune Yard' }]);
Order.find = () => chain(history);

const call = async (handler, req) => {
  const res = createMockRes();
  await handler(req, res, (err) => err && console.error(err));
  return res;
};

// Scoping
assert((await call(getVendorOrderDetail, { params: { id: order._id.toString() }, vendorId: otherVendorId })).statusCode === 404, "Another vendor cannot open this vendor's order (404)");
assert((await call(getVendorOrderDetail, { params: { id: 'nope' }, vendorId })).statusCode === 404, 'An invalid id returns 404');
assert((await call(getVendorOrderDetail, { params: { id: order._id.toString() } })).statusCode === 403, 'A user without a vendor profile is refused (403)');

// Finalized order
{
  const res = await call(getVendorOrderDetail, { params: { id: order._id.toString() }, vendorId });
  const d = res.body.data;
  assert(res.statusCode === 200 && d.kind === 'order' && d.code === '#ORD-1', 'Order detail loads with its order code');
  assert(d.offer.totalValue === 12100000 && d.offer.unitPricePerKg === 121 && d.offer.marketDeltaPct === 10, 'Offer summary has value, rate and the gap to the market average');
  assert(d.specs.some((s) => s.requirement === 'Lead Purity' && s.target === '99.90%') && d.specs.some((s) => s.requirement === 'Packaging Type' && s.note === 'ISPM 15'), 'Specifications come from the lot');
  assert(d.milestones.length === 2 && d.milestones[0].key === 'pickup' && d.milestones[0].detail.includes('Northline') && d.milestones[1].detail === 'Detroit Dock', 'Timeline lists only milestones that have data');
  assert(d.buyer.name === 'Asha Rao' && d.buyer.successRate === 66.7 && d.buyer.totalVolumeMT === 130 && d.buyer.totalOrders === 4, 'Buyer stats are calculated from their orders with this vendor');
  assert(d.inventoryMatch.stockMT === 300 && d.inventoryMatch.compatible === true && d.inventoryMatch.remainingPct === 66.7, 'Inventory match is calculated from unsold stock of the same material');
  assert(d.deal.canRespond === true, 'An order linked to an open request can still be answered');
}

// Recorded specifications, timeline, terms and buyer details are used when present
{
  const enriched = {
    ...order,
    _id: oid(),
    paymentTerms: 'Net 30',
    offerExpiresAt: new Date('2026-12-01'),
    specifications: [{ requirement: 'Contaminant Max (Sb)', targetMetric: '0.001%', tolerance: 'Strict' }],
    timeline: [{ title: 'Proposed Pickup', date: new Date('2026-11-12'), location: 'Port of Houston', carrier: 'Vanguard', status: 'current' }],
    buyerProfile: { name: 'Apex Industrial', hq: 'Chicago, IL', rating: 5, bio: 'Tier-1 consumer' },
  };
  Order.findOne = ({ _id, vendor }) => chain(String(_id) === String(enriched._id) && String(vendor) === String(vendorId) ? enriched : null);
  const d = (await call(getVendorOrderDetail, { params: { id: enriched._id.toString() }, vendorId })).body.data;
  assert(d.specs.length === 1 && d.specs[0].target === '0.001%' && d.specs[0].note === 'Strict', 'Recorded specifications replace the derived ones');
  assert(d.milestones.length === 1 && d.milestones[0].state === 'current' && d.milestones[0].detail === 'Port of Houston. Carrier: Vanguard', 'Recorded timeline is returned with its state');
  assert(d.offer.paymentTerms === 'Net 30' && new Date(d.offer.expiresAt).getFullYear() === 2026, 'Payment terms and offer expiry are returned');
  assert(d.buyer.name === 'Apex Industrial' && d.buyer.hq === 'Chicago, IL' && d.buyer.rating === 5 && d.buyer.bio === 'Tier-1 consumer', 'Recorded buyer details are returned alongside the calculated stats');
  Order.findOne = ({ _id, vendor }) => chain(String(_id) === String(order._id) && String(vendor) === String(vendorId) ? order : null);
}

// Open request and turn handling
{
  const res = await call(getVendorOrderDetail, { params: { id: openBid._id.toString() }, vendorId });
  assert(res.body.data.kind === 'request' && res.body.data.status === 'PENDING REVIEW' && res.body.data.deal.canRespond === true, 'Open request waiting on the vendor can be answered');
  const waiting = await call(getVendorOrderDetail, { params: { id: counteredBid._id.toString() }, vendorId });
  assert(waiting.body.data.deal.canRespond === false && waiting.body.data.status === 'COUNTER OFFER', "Request waiting on the buyer cannot be answered");
}

// Responding out of turn is refused
{
  const res = await call(respondToOrderApproval, { params: { id: counteredBid._id.toString() }, body: { action: 'approve' }, vendorId, user: { _id: oid() }, vendor: {} });
  assert(res.statusCode === 400 && /buyer's turn/.test(res.body.message), "A vendor cannot approve while it is the buyer's turn (400)");
}

// Counter offer with a revised quantity, and a decline with a reason
{
  const fresh = () => ({ _id: oid(), vendor: vendorId, operator, lotId: '#LOT-9', quantityMT: 100, unitPricePerKg: 121, amount: 12100000, status: 'pending', currentTurn: 'vendor', save: async function () { return this; } });
  let current = fresh();
  Bid.findOne = () => chain(current);
  Conversation.findOne = async () => null;
  const respond = (body) => call(respondToOrderApproval, { params: { id: current._id.toString() }, body, vendorId, user: { _id: oid() }, vendor: {} });

  let res = await respond({ action: 'counter', counterPrice: 118, counterQuantity: 150 });
  assert(res.statusCode === 400 && current.quantityMT === 100, 'A counter cannot offer more than the buyer asked for (400, bid unchanged)');
  res = await respond({ action: 'counter', counterPrice: 118, counterQuantity: 0 });
  assert(res.statusCode === 400, 'A counter quantity of zero is refused (400)');

  res = await respond({ action: 'counter', counterPrice: 118, counterQuantity: 80, notes: 'Delivery in 10 days' });
  assert(
    res.statusCode === 200 && current.quantityMT === 80 && current.amount === 9440000 && current.status === 'countered' && current.currentTurn === 'operator' && current.notes === 'Delivery in 10 days',
    'A valid counter updates rate, quantity and total, and passes the turn to the buyer'
  );

  current = fresh();
  res = await respond({ action: 'counter', counterPrice: 118 });
  assert(res.statusCode === 200 && current.quantityMT === 100 && current.amount === 11800000, 'A counter without a quantity keeps the requested quantity');

  current = fresh();
  res = await respond({ action: 'reject', notes: 'Stock already committed' });
  assert(res.statusCode === 200 && current.status === 'declined' && current.declineReason === 'Stock already committed' && current.currentTurn === null, 'Declining records the reason and closes the request');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

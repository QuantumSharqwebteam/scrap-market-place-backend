import mongoose from 'mongoose';
import Lot from './src/models/Lot.js';
import Order from './src/models/Order.js';
import Bid from './src/models/Bid.js';
import Conversation from './src/models/Conversation.js';
import { getVendorOverview } from './src/controllers/vendorPortalController.js';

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

// Query stub: supports sort / populate / select / lean and awaiting
const chain = (value) => {
  const q = { sort: () => q, populate: () => q, select: () => q, lean: () => q, then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};

const oid = () => new mongoose.Types.ObjectId();
const vendorId = oid();
const operatorId = oid();
const conversationId = oid();

const setData = ({ lots = [], orders = [], bids = [], conversations = [] }) => {
  Lot.find = () => chain(lots);
  Order.find = () => chain(orders);
  Bid.find = () => chain(bids);
  Conversation.find = () => chain(conversations);
};

const run = async (vendor) => {
  const res = createMockRes();
  await getVendorOverview({ vendorId, vendor }, res, (err) => err && console.error(err));
  return res;
};

console.log('\n🧪 Vendor Overview Test Suite\n');

// --- A vendor with no activity gets empty states, never sample data -------------------
{
  setData({});
  const res = await run({ _id: vendorId, companyName: 'Empty Co' });
  const d = res.body.data;
  assert(res.statusCode === 200, 'Overview returns 200 for a vendor with no records');
  assert(d.stats.totalRevenueRaw === 0 && d.stats.activeBatchesCount === 0 && d.stats.activeBatchesMT === 0, 'No revenue or batches are invented');
  assert(d.stats.extractionEfficiency === null && d.stats.revenueGrowthYoY === null, 'Efficiency and growth are null without data');
  assert(d.stats.complianceHealth.nextAudit === null && d.stats.complianceHealth.iso14001 === 'Not listed', 'Compliance has no default status or audit date');
  assert(d.activeNegotiations.length === 0 && d.logisticsPipeline.length === 0 && d.inventoryStatus.length === 0, 'Negotiations, pipeline and inventory are empty arrays');
  assert(d.marketPerformance.length === 7 && d.marketPerformance.every((b) => b.value === 0) && d.marketPerformance[6].label === 'CURRENT', 'Chart has 7 zero-valued months ending in CURRENT');
}

// --- A vendor with real records -------------------------------------------------------
{
  const now = new Date();
  const lastYear = new Date(now.getFullYear() - 1, now.getMonth(), Math.max(1, now.getDate() - 5));
  const lots = [
    { _id: oid(), lotId: '#LOT-1', material: 'Lead Ingots', quantity: 10, pricePerKg: 150, leadPurity: 99.8, status: 'Available' },
    { _id: oid(), lotId: '#LOT-2', material: 'Battery Residue', quantity: 5, pricePerKg: 20, leadPurity: 42, status: 'Available' },
    { _id: oid(), lotId: '#LOT-3', material: 'Sold Lot', quantity: 100, pricePerKg: 100, leadPurity: 90, status: 'Sold' },
  ];
  const orders = [
    { _id: oid(), orderId: '#ORD-1', status: 'Processing', value: 300000, quantity: 2, createdAt: now, originFacility: 'Pune Yard' },
    { _id: oid(), orderId: '#ORD-2', status: 'Delivered', value: 100000, quantity: 1, createdAt: lastYear },
    { _id: oid(), orderId: '#ORD-3', status: 'Cancelled', value: 999999, quantity: 9, createdAt: now },
  ];
  const bids = [
    { _id: oid(), operator: { _id: operatorId }, lotId: '#LOT-1', status: 'countered', lastActionBy: 'vendor', unitPricePerKg: 148, quantityMT: 4, material: 'Lead Ingots', amount: 592000 },
    { _id: oid(), operator: { _id: oid() }, lotId: '#LOT-2', status: 'pending', unitPricePerKg: 18, quantityMT: 2, material: 'Battery Residue', amount: 36000 },
  ];
  setData({ lots, orders, bids, conversations: [{ _id: conversationId, operator: operatorId }] });

  const res = await run({ _id: vendorId, companyName: 'Real Co', complianceStatus: 'compliant', complianceCertifications: ['ISO 14001', 'R2v3'], lastAudit: new Date('2025-01-15') });
  const d = res.body.data;
  assert(d.stats.totalRevenueRaw === 400000, 'Revenue sums non-cancelled orders only (cancelled excluded)');
  assert(d.stats.revenueGrowthYoY === '+200% vs LY', 'Growth compares the last 12 months with the 12 months before');
  assert(d.stats.activeBatchesCount === 2 && d.stats.activeBatchesMT === 15, 'Active batches exclude sold lots and total their metric tons');
  assert(d.stats.extractionEfficiencyValue === 70.9, 'Efficiency is the average purity of active lots');
  assert(d.stats.complianceHealth.iso14001 === 'Active' && d.stats.complianceHealth.r2v3Status === 'Compliant' && /2026/.test(d.stats.complianceHealth.nextAudit), 'Compliance and next audit come from the vendor record');
  assert(d.marketPerformance[6].value === 300000, 'The CURRENT bar holds this month\'s revenue');
  assert(d.activeNegotiations[0].conversationId === String(conversationId) && d.activeNegotiations[1].conversationId === null, 'Each negotiation links to its own chat thread');
  assert(d.activeNegotiations[0].priceDisplay === 'YOU: ₹1,48,000/mt' && d.activeNegotiations[1].priceDisplay === 'LATEST: ₹18,000/mt', 'Rates are shown in INR per metric ton');
  assert(d.logisticsPipeline.length === 1 && d.logisticsPipeline[0].type === 'PICKUP SCHEDULED' && d.logisticsPipeline[0].subtitle.includes('Pune Yard'), 'Pipeline lists only active orders with real details');
  assert(d.inventoryStatus[0].valuation === '₹15,00,000' && d.inventoryStatus[0].purity === '99.8%' && d.inventoryStatus[1].purityColor === 'red', 'Inventory valuation is INR and low purity is flagged red');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);

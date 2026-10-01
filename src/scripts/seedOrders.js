/**
 * Seed ~60 sample orders for ONE operator (local testing only — pagination, filters, dashboards).
 *
 * Usage (from /backend):
 *   npm run seed:orders -- --email operator@example.com   seed / refresh the sample orders
 *   npm run seed:orders -- --email operator@example.com --clean   remove only the seeded orders
 *   npm run seed:orders -- --email operator@example.com --vendor-email vendor@example.com
 *       attach every seeded order to that one vendor, so its Sales History has data to page through
 *
 * - --email may be omitted when the database has exactly one operator account.
 * - Orders are attached to that operator's own vendors (add vendors first).
 * - Idempotent: orders are keyed by order ID (#ORD-1001 ... #ORD-1060) and tagged in `notes`,
 *   so re-running updates them in place instead of duplicating, and --clean only removes seeded rows.
 *   Existing orders that already use one of these IDs are never overwritten.
 * - Refuses to run when NODE_ENV or the database name looks like production.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import Order from '../models/Order.js';

export const SEED_TAG = '[SEED_ORDERS]';

// Orders created by this script: #ORD-1001 ... #ORD-1030
const FIRST_ORDER_NUMBER = 1001;

// Commodity -> indicative price per kg (INR), used to compute realistic order values
const COMMODITIES = [
  { name: 'Lead Scrap & VRLA Cells', pricePerKg: 165, purity: 96.5 },
  { name: 'Lead-Acid Batteries', pricePerKg: 150, purity: 98.5 },
  { name: 'Soft Lead Ingots (99.97%)', pricePerKg: 185, purity: 99.97 },
  { name: 'Automotive Battery Scrap', pricePerKg: 140, purity: 94.0 },
  { name: 'Industrial Gel Packs', pricePerKg: 178, purity: 97.8 },
  { name: 'Refined Lead Bullion', pricePerKg: 196, purity: 99.9 },
];

const QUANTITIES_MT = [45, 22, 15, 12.8, 30, 18, 25, 40, 8.5, 35];

// Sample logistics locations shown on in-transit orders
const TRANSIT_LOCATIONS = ['Toledo, OH', 'Chicago, IL', 'Indianapolis, IN', 'Columbus, OH', 'Pittsburgh, PA'];

// Expected delivery dates, staggered across the period
const EXPECTED_DATES = [
  '2026-09-26', '2026-09-29', '2026-10-02', '2026-10-06', '2026-10-12',
  '2026-10-15', '2026-10-19', '2026-10-23', '2026-10-28', '2026-11-03',
];

/**
 * Status plan for the 30 orders. Display labels from the request map onto the Order model's enum:
 *   PROCESSING -> Processing | IN_TRANSIT -> On the Way (what the Orders page "In Transit" tab filters)
 *   AWAITING DOCS -> Awaiting Docs | PICKUP SCHEDULED -> Dispatched (+ pickup date) | DELIVERED -> Delivered
 */
const STATUS_PLAN = [
  ...Array(8).fill('Processing'),
  ...Array(7).fill('On the Way'),
  ...Array(6).fill('Awaiting Docs'),
  ...Array(5).fill('Dispatched'),
  ...Array(4).fill('Delivered'),
];

// Sample manifest details (carrier, packing, destination) for the seeded orders
const GRADES = ['Industrial', 'Grade A Industrial', 'Smelter Grade'];
const PACKING = [
  'Stacked on Pallets (Standard ISPM 15)',
  'Shrink-wrapped pallets (approx 1 MT each)',
  'Steel strapped bundles',
];
const CARRIERS = [
  { carrierName: 'Global Logistics Corp.', driverName: 'Marcus V.', vehicleId: 'LC-9042' },
  { carrierName: 'Northline Freight', driverName: 'Elena R.', vehicleId: 'NF-3318' },
  { carrierName: 'Prairie Haul Co.', driverName: 'Tom K.', vehicleId: 'PH-7751' },
];
const DESTINATION_ADDRESSES = ['1902 Industrial Way, Allentown, PA', '640 Foundry Rd, Toledo, OH'];

const DAY = 24 * 60 * 60 * 1000;

// Older orders for the Purchase History page: spread over Feb 2023 - Aug 2026
// (mostly completed, some cancelled, and the most recent few still moving)
const HISTORY_START = new Date('2023-02-01T12:00:00Z');
const HISTORY_END = new Date('2026-08-15T12:00:00Z');
const HISTORY_STATUSES = [
  ...Array.from({ length: 26 }, (_, k) => ['Completed', 'Completed', 'Delivered', 'Completed', 'Cancelled'][k % 5]),
  'On the Way',
  'Dispatched',
  'On the Way',
  'Dispatched',
];

/**
 * Pure builder (no database access): returns the order specs for the given operator / vendors.
 * @param {Object} options
 * @param {*} options.operatorId
 * @param {Array<*>} options.vendorIds  at least one vendor id (assigned round-robin)
 * @param {string} [options.buyerName]
 * @param {Date} [options.now]
 */
export const buildOrderSpecs = ({ operatorId, vendorIds, buyerName = '', now = new Date() }) => {
  if (!vendorIds?.length) throw new Error('At least one vendor is required to seed orders');

  // Interleave statuses so every page of a table shows a mix
  const statuses = [];
  const buckets = {};
  STATUS_PLAN.forEach((s) => (buckets[s] = (buckets[s] || 0) + 1));
  const order = Object.keys(buckets);
  while (statuses.length < STATUS_PLAN.length) {
    for (const s of order) {
      if (buckets[s] > 0) {
        statuses.push(s);
        buckets[s] -= 1;
      }
    }
  }

  const activeCount = statuses.length;
  const allStatuses = [...statuses, ...HISTORY_STATUSES];

  return allStatuses.map((status, i) => {
    const isHistory = i >= activeCount;
    const commodity = COMMODITIES[i % COMMODITIES.length];
    const quantity = QUANTITIES_MT[i % QUANTITIES_MT.length];
    const historyIndex = i - activeCount;
    const createdAt = isHistory
      ? new Date(
          HISTORY_START.getTime() +
            (historyIndex * (HISTORY_END.getTime() - HISTORY_START.getTime())) / (HISTORY_STATUSES.length - 1)
        )
      : new Date(now.getTime() - (STATUS_PLAN.length - i) * 1.5 * DAY);
    const expectedDate = isHistory
      ? new Date(createdAt.getTime() + 7 * DAY)
      : new Date(`${EXPECTED_DATES[i % EXPECTED_DATES.length]}T12:00:00Z`);
    const value = Number((quantity * 1000 * commodity.pricePerKg).toFixed(2));

    const spec = {
      orderId: `#ORD-${FIRST_ORDER_NUMBER + i}`,
      operator: operatorId,
      vendor: vendorIds[i % vendorIds.length],
      commodity: commodity.name,
      quantity,
      unit: 'MT',
      purity: commodity.purity,
      buyerName,
      status,
      expectedDate,
      value,
      currency: 'INR',
      batchId: `LT-BAT-${9000 + i}`,
      grade: GRADES[i % GRADES.length],
      packingDetails: PACKING[i % PACKING.length],
      destinationAddress: DESTINATION_ADDRESSES[i % DESTINATION_ADDRESSES.length],
      arrivalWindowStart: expectedDate,
      arrivalWindowEnd: new Date(expectedDate.getTime() + 2.5 * 60 * 60 * 1000),
      notes: `${SEED_TAG} Sample order for pagination and purchase history testing`,
      createdAt,
      trackingHistory: [{ status: 'Order Placed', note: 'Order created', timestamp: createdAt }],
    };

    if (status !== 'Processing' && status !== 'Awaiting Docs' && status !== 'Cancelled') {
      Object.assign(spec, CARRIERS[i % CARRIERS.length]);
      spec.purityVerifiedAt = new Date(createdAt.getTime() + 1 * DAY);
      spec.pickupScheduledAt = new Date(createdAt.getTime() + 1.5 * DAY);
      spec.pickupDate = new Date(createdAt.getTime() + 3 * DAY);
      spec.trackingHistory.push(
        { status: 'Purity Verified', note: 'Lab analysis confirmed', timestamp: spec.purityVerifiedAt },
        { status: 'Pickup Scheduled', note: 'Carrier booked', timestamp: spec.pickupScheduledAt }
      );
    }
    if (status === 'On the Way' || status === 'Delivered' || status === 'Completed') {
      spec.inTransitAt = new Date(createdAt.getTime() + 3 * DAY);
      spec.currentLocation = TRANSIT_LOCATIONS[i % TRANSIT_LOCATIONS.length];
      spec.trackingHistory.push({
        status: 'In Transit',
        note: 'Shipment departed',
        location: spec.currentLocation,
        timestamp: spec.inTransitAt,
      });
    }
    if (status === 'Cancelled') {
      spec.trackingHistory.push({
        status: 'Cancelled',
        note: 'Order cancelled before dispatch',
        timestamp: new Date(createdAt.getTime() + 1 * DAY),
      });
    }
    if (status === 'Delivered' || status === 'Completed') {
      spec.deliveredAt = new Date(createdAt.getTime() + 5 * DAY);
      spec.trackingHistory.push({ status: 'Delivered', note: 'Delivery confirmed', timestamp: spec.deliveredAt });
    }
    return spec;
  });
};

const getArg = (name) => {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
};

const run = async () => {
  try {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch {
    // public DNS is optional
  }
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });

  const isClean = process.argv.includes('--clean') || process.argv.includes('--cleanup');

  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  if (nodeEnv === 'production') {
    console.error('SAFETY ERROR: seed scripts are for local testing only (NODE_ENV=production).');
    process.exit(1);
  }

  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('Database connection URI (MONGODB_URI) is missing from the environment.');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  const dbName = mongoose.connection.name;
  console.log(`[Safety Check] Connected to database "${dbName}" (NODE_ENV: ${nodeEnv})`);
  if (/prod/i.test(dbName)) {
    console.error(`SAFETY ERROR: database name "${dbName}" looks like production. Aborting.`);
    await mongoose.disconnect();
    process.exit(1);
  }

  try {
    // Operator
    const email = getArg('email')?.toLowerCase().trim();
    let operator;
    if (email) {
      operator = await User.findOne({ email, role: 'operator' });
      if (!operator) throw new Error(`No operator account found with email ${email}`);
    } else {
      const operators = await User.find({ role: 'operator' }).select('fullName email');
      if (operators.length !== 1) {
        throw new Error(
          `Found ${operators.length} operator accounts; pass --email <operator email> to choose one.`
        );
      }
      operator = operators[0];
    }
    console.log(`Operator: ${operator.fullName} (${operator.email})`);

    if (isClean) {
      const result = await Order.deleteMany({
        operator: operator._id,
        notes: { $regex: /^\[SEED_ORDERS\]/ },
      });
      console.log(`Removed ${result.deletedCount} seeded order(s).`);
      return;
    }

    // Vendors belonging to this operator
    const vendorEmail = getArg('vendor-email')?.toLowerCase().trim();
    let vendors;
    if (vendorEmail) {
      const vendor = await Vendor.findOne({ secureEmail: vendorEmail }).select('_id');
      if (!vendor) throw new Error(`No vendor record found with secure email ${vendorEmail}`);
      vendors = [vendor];
    } else {
      vendors = await Vendor.find({ addedBy: operator._id }).select('_id');
    }
    if (vendors.length === 0) {
      throw new Error('This operator has no vendors yet. Add at least one vendor first, then re-run.');
    }

    const specs = buildOrderSpecs({
      operatorId: operator._id,
      vendorIds: vendors.map((v) => v._id),
      buyerName: operator.fullName,
    });

    let created = 0;
    let updated = 0;
    const skipped = [];
    for (const spec of specs) {
      const existing = await Order.findOne({ orderId: spec.orderId }).select('operator notes');
      if (existing) {
        const isOurs =
          String(existing.operator) === String(operator._id) && String(existing.notes || '').startsWith(SEED_TAG);
        if (!isOurs) {
          skipped.push(spec.orderId);
          continue;
        }
      }
      await Order.updateOne({ orderId: spec.orderId }, { $set: spec }, {
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        timestamps: false, // keep the staggered createdAt dates
      });
      if (existing) updated += 1;
      else created += 1;
    }

    console.log(`Created ${created}, refreshed ${updated}, skipped ${skipped.length} order(s).`);
    if (skipped.length) {
      console.warn(`Skipped (order ID already used by a real order): ${skipped.join(', ')}`);
    }
    const total = await Order.countDocuments({ operator: operator._id });
    console.log(`Operator now has ${total} order(s) in total.`);
  } catch (error) {
    console.error('Failed to seed orders:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

// Run only when executed directly (the builder above is imported by tests)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run();
}

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import Lot from '../models/Lot.js';
import Bid from '../models/Bid.js';

try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

const SEED_TAG = '[SEED_ACTIVE_DEALS]';

/**
 * Seed script for Operator Active Deals
 * 
 * Flags:
 *   --clean / --cleanup : Remove all seeded active deals records
 */
const run = async () => {
  const isCleanOnly = process.argv.includes('--clean') || process.argv.includes('--cleanup');

  // Environment and Safety Check
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  if (nodeEnv === 'production') {
    console.error('SAFETY ERROR: Seed script cannot run when NODE_ENV is "production"!');
    process.exit(1);
  }

  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('Database connection URI missing from environment');
    process.exit(1);
  }

  if (mongoUri.toLowerCase().includes('production')) {
    console.error('SAFETY ERROR: Seed script cannot run on a production database URI!');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  const dbName = mongoose.connection.name;
  console.log(`[Safety Check] Connected to database: "${dbName}" (NODE_ENV: "${nodeEnv}")`);

  if (dbName.toLowerCase().includes('production')) {
    console.error(`SAFETY ERROR: Database name "${dbName}" contains "production". Aborting.`);
    await mongoose.disconnect();
    process.exit(1);
  }

  try {
    if (isCleanOnly) {
      console.log('\n--- Cleaning up seeded deals ---');
      const deleteResult = await Bid.deleteMany({
        $or: [
          { isSeedData: true },
          { notes: { $regex: /\[SEED_ACTIVE_DEALS\]/ } },
        ],
      });
      console.log(`Successfully removed ${deleteResult.deletedCount} seeded deal(s).`);
      return;
    }

    console.log('\n--- Seeding Active Deals for Operator "jimmy" ---');

    // 1. Find operator "jimmy"
    let jimmy = await User.findOne({
      role: 'operator',
      $or: [
        { fullName: { $regex: /^jimmy$/i } },
        { email: { $regex: /jimmy/i } },
      ],
    });

    if (!jimmy) {
      console.log('Operator "jimmy" not found, looking for any operator...');
      jimmy = await User.findOne({ role: 'operator' });
    }

    if (!jimmy) {
      console.error('No operator user found in database. Please register an operator first.');
      process.exit(1);
    }
    console.log(`Operator identified: "${jimmy.fullName}" (${jimmy.email}, ID: ${jimmy._id})`);

    // 2. Lookup existing Lots and Vendors
    const lots = await Lot.find({}).populate('vendor');
    if (lots.length === 0) {
      console.error('No lots found in database to attach deals to.');
      process.exit(1);
    }
    console.log(`Found ${lots.length} existing lots in database.`);

    // Match lots by lotId or index
    const lotAX9044 = lots.find(l => l.lotId === '#AX-9044') || lots[0];
    const lotAP8720 = lots.find(l => l.lotId === '#AP-8720') || lots[1] || lots[0];
    const lotAX9880 = lots.find(l => l.lotId === '#AX-9880') || lots[2] || lots[0];
    const lotAX8795 = lots.find(l => l.lotId === '#AX-8795') || lots[3] || lots[0];

    // Helper to calculate total
    const calcTotal = (qtyMT, ratePerKg) => Number((qtyMT * 1000 * ratePerKg).toFixed(2));

    // Define 4 Deals specification:
    // Deal 1: Operator's turn (pending initial vendor offer) -> YOUR TURN
    const deal1Specs = {
      seedIdentifier: 'DEAL-SEED-OP-1',
      lot: lotAX9044._id,
      lotId: lotAX9044.lotId,
      batchTitle: lotAX9044.title || `${lotAX9044.lotId} - ${lotAX9044.quantity} MT ${lotAX9044.material}`,
      material: lotAX9044.material || 'Mixed VRLA & Industrial Lead Scrap',
      quantityMT: lotAX9044.quantity || 40,
      unitPricePerKg: lotAX9044.pricePerKg || 165,
      operator: jimmy._id,
      vendor: lotAX9044.vendor?._id || lotAX9044.vendor,
      status: 'pending',
      currentTurn: 'operator',
      lastActionBy: 'vendor',
      notes: `${SEED_TAG} Initial batch listing offer from supplier. Ready for operator counter or accept.`,
      history: [
        {
          proposedBy: 'vendor',
          unitPricePerKg: lotAX9044.pricePerKg || 165,
          quantityMT: lotAX9044.quantity || 40,
          amount: calcTotal(lotAX9044.quantity || 40, lotAX9044.pricePerKg || 165),
          notes: 'Standard spot listing rate',
          createdAt: new Date(Date.now() - 3600000 * 4),
        },
      ],
    };

    // Deal 2: Operator's turn (vendor counter-offered to operator) -> YOUR TURN
    const deal2VendorRate = (lotAP8720.pricePerKg || 168) + 4;
    const deal2Specs = {
      seedIdentifier: 'DEAL-SEED-OP-2',
      lot: lotAP8720._id,
      lotId: lotAP8720.lotId,
      batchTitle: lotAP8720.title || `${lotAP8720.lotId} - ${lotAP8720.quantity} MT ${lotAP8720.material}`,
      material: lotAP8720.material || 'Lead Scrap & VRLA Cells',
      quantityMT: lotAP8720.quantity || 45,
      unitPricePerKg: deal2VendorRate,
      operator: jimmy._id,
      vendor: lotAP8720.vendor?._id || lotAP8720.vendor,
      status: 'pending',
      currentTurn: 'operator',
      lastActionBy: 'vendor',
      notes: `${SEED_TAG} Vendor submitted revised terms. Operator turn to Counter or Decline.`,
      history: [
        {
          proposedBy: 'operator',
          unitPricePerKg: 162,
          quantityMT: lotAP8720.quantity || 45,
          amount: calcTotal(lotAP8720.quantity || 45, 162),
          notes: 'Initial procurement counter offer',
          createdAt: new Date(Date.now() - 3600000 * 24),
        },
        {
          proposedBy: 'vendor',
          unitPricePerKg: deal2VendorRate,
          quantityMT: lotAP8720.quantity || 45,
          amount: calcTotal(lotAP8720.quantity || 45, deal2VendorRate),
          notes: 'Adjusted rate considering FOB logistics',
          createdAt: new Date(Date.now() - 3600000 * 2),
        },
      ],
    };

    // Deal 3: Vendor's turn (operator countered, pending vendor response) -> PENDING VENDOR
    const deal3OperatorRate = 199;
    const deal3Qty = lotAX9880.quantity || 120;
    const deal3Specs = {
      seedIdentifier: 'DEAL-SEED-OP-3',
      lot: lotAX9880._id,
      lotId: lotAX9880.lotId,
      batchTitle: lotAX9880.title || `${lotAX9880.lotId} - ${deal3Qty} MT ${lotAX9880.material}`,
      material: lotAX9880.material || 'Refined Soft Lead Ingots',
      quantityMT: deal3Qty,
      unitPricePerKg: deal3OperatorRate,
      operator: jimmy._id,
      vendor: lotAX9880.vendor?._id || lotAX9880.vendor,
      status: 'countered',
      currentTurn: 'vendor',
      lastActionBy: 'operator',
      notes: `${SEED_TAG} Counter offer sent by Jimmy: ₹1,99,000/MT. Awaiting vendor response.`,
      history: [
        {
          proposedBy: 'vendor',
          unitPricePerKg: 211,
          quantityMT: deal3Qty,
          amount: calcTotal(deal3Qty, 211),
          notes: 'Original asking price ₹211/kg',
          createdAt: new Date(Date.now() - 3600000 * 48),
        },
        {
          proposedBy: 'operator',
          unitPricePerKg: deal3OperatorRate,
          quantityMT: deal3Qty,
          amount: calcTotal(deal3Qty, deal3OperatorRate),
          notes: 'Target contract rate ₹1,99,000/MT',
          createdAt: new Date(Date.now() - 3600000 * 6),
        },
      ],
    };

    // Deal 4: Declined deal (declined by operator, must NOT appear on Active Deals card)
    const deal4Specs = {
      seedIdentifier: 'DEAL-SEED-OP-4',
      lot: lotAX8795._id,
      lotId: lotAX8795.lotId,
      batchTitle: lotAX8795.title || `${lotAX8795.lotId} - ${lotAX8795.quantity} MT ${lotAX8795.material}`,
      material: lotAX8795.material || 'Drained Automotive Lead-Acid Batteries',
      quantityMT: lotAX8795.quantity || 22,
      unitPricePerKg: lotAX8795.pricePerKg || 159,
      operator: jimmy._id,
      vendor: lotAX8795.vendor?._id || lotAX8795.vendor,
      status: 'declined',
      currentTurn: null,
      lastActionBy: 'operator',
      declineReason: 'Price above quarterly budget ceiling for drained automotive scrap',
      notes: `${SEED_TAG} Deal declined by operator. Historical record.`,
      history: [
        {
          proposedBy: 'vendor',
          unitPricePerKg: lotAX8795.pricePerKg || 159,
          quantityMT: lotAX8795.quantity || 22,
          amount: calcTotal(lotAX8795.quantity || 22, lotAX8795.pricePerKg || 159),
          notes: 'Listing offer',
          createdAt: new Date(Date.now() - 3600000 * 72),
        },
      ],
    };

    const dealsToSeed = [deal1Specs, deal2Specs, deal3Specs, deal4Specs];

    for (const spec of dealsToSeed) {
      const calculatedAmount = calcTotal(spec.quantityMT, spec.unitPricePerKg);

      // Check if seeded deal already exists to ensure idempotency
      const existing = await Bid.findOne({
        operator: spec.operator,
        lotId: spec.lotId,
        $or: [
          { isSeedData: true },
          { notes: { $regex: /\[SEED_ACTIVE_DEALS\]/ } },
        ],
      });

      const payload = {
        lot: spec.lot,
        lotId: spec.lotId,
        batchTitle: spec.batchTitle,
        material: spec.material,
        quantityMT: spec.quantityMT,
        unitPricePerKg: spec.unitPricePerKg,
        amount: calculatedAmount,
        currency: 'INR',
        status: spec.status,
        currentTurn: spec.currentTurn,
        lastActionBy: spec.lastActionBy,
        declineReason: spec.declineReason || '',
        notes: spec.notes,
        history: spec.history,
        operator: spec.operator,
        vendor: spec.vendor,
        isSeedData: true,
      };

      if (existing) {
        await Bid.findByIdAndUpdate(existing._id, payload);
        console.log(`[Updated] ${spec.lotId} -> Status: ${spec.status}, Turn: ${spec.currentTurn || 'none'}, Amount: ₹${calculatedAmount.toLocaleString('en-IN')}`);
      } else {
        const created = await Bid.create(payload);
        console.log(`[Created] ${spec.lotId} -> Status: ${spec.status}, Turn: ${spec.currentTurn || 'none'}, Amount: ₹${calculatedAmount.toLocaleString('en-IN')}`);
      }
    }

    console.log('\nSeed script finished successfully!');
    console.log('Summary of active deals in DB:');
    const openDeals = await Bid.find({
      operator: jimmy._id,
      status: { $in: ['pending', 'countered', 'open'] },
    });
    console.log(`Total Active Deals for Jimmy: ${openDeals.length}`);
    openDeals.forEach(d => {
      console.log(` - ${d.lotId}: ${d.material} (${d.quantityMT} MT) | Turn: ${d.currentTurn} | Amount: ₹${d.amount.toLocaleString('en-IN')} | Price/MT: ₹${(d.unitPricePerKg * 1000).toLocaleString('en-IN')}`);
    });

  } catch (err) {
    console.error('Error during seed operation:', err);
  } finally {
    await mongoose.disconnect();
  }
};

run();

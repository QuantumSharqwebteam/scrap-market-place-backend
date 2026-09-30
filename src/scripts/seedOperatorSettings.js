/**
 * Seed starting Operator Settings data for ONE operator account (local testing only).
 *
 * Usage:
 *   node src/scripts/seedOperatorSettings.js --email operator@example.com
 *
 * Seeds: procurement profile, material preferences, price fixing, 2FA threshold,
 * ERP integration (with a freshly generated key), RBAC matrix, whitelist entries
 * for the operator's existing vendors, and sample team member accounts.
 *
 * Payment-term and currency dropdown options are seeded by seedListingOptions.js.
 */
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import OperatorSettings from '../models/OperatorSettings.js';
import { encrypt, generateApiKey, maskApiKey, hashValue } from '../utils/cryptoUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const settingsData = {
  procurementProfile: {
    facilityName: 'Apex Recycling Plant - West Coast',
    procurementLimit: 250000,
    defaultPaymentTerms: 'Net 30',
    billingCurrency: 'USD',
  },
  materialPreferences: {
    minimumPurity: 99.97,
    targetVolume: 1200,
    lowStockAlertEnabled: true,
    lowStockThreshold: 200,
  },
  securityAccess: {
    twoFactorThreshold: 10000,
  },
  erpIntegrationName: 'SAP S/4HANA v2.1.8',
  priceFixing: {
    baseMaterialRate: 500,
    marketAdjustment: 15,
    manualPriceOverride: true,
  },
  rbac: {
    roles: [
      { key: 'vendor', label: 'Vendor' },
      { key: 'staff', label: 'Staff' },
      { key: 'director', label: 'Director' },
      { key: 'admin', label: 'Admin' },
    ],
    modules: [
      { key: 'weighbridge_ops', label: 'Weighbridge Operations', grants: ['admin', 'director', 'vendor'] },
      { key: 'financial_approval', label: 'Financial Appr.', grants: ['admin', 'director'] },
      { key: 'audit_trail', label: 'Audit Trail Logs', grants: ['admin', 'director', 'vendor'] },
      { key: 'inventory', label: 'Inventory Management', grants: ['admin', 'director', 'vendor', 'staff'] },
    ],
  },
};

// Clearly-fake sample team members (example.com). Passwords are random and never printed.
const teamMembers = [
  {
    fullName: 'Alexander Pierce',
    jobTitle: 'Super Administrator',
    email: 'alexander.pierce@example.com',
    employeeId: 'HQ-01024',
    phoneNumber: '+1 (555) 012-9984',
    designationRole: 'admin',
    modulePermissions: [
      { module: 'weighbridge_ops', level: 'full' },
      { module: 'financial_approval', level: 'full' },
      { module: 'audit_trail', level: 'full' },
      { module: 'inventory', level: 'view' },
    ],
  },
  {
    fullName: 'Sarah Jenkins',
    jobTitle: 'Plant HOD',
    email: 'sarah.jenkins@example.com',
    employeeId: 'HQ-01031',
    phoneNumber: '+1 (555) 014-2270',
    designationRole: 'director',
    modulePermissions: [
      { module: 'weighbridge_ops', level: 'full' },
      { module: 'financial_approval', level: 'view' },
      { module: 'inventory', level: 'full' },
    ],
  },
  {
    fullName: 'Rajesh Kumar',
    jobTitle: 'Inventory Staff',
    email: 'rajesh.kumar@example.com',
    employeeId: 'HQ-01047',
    phoneNumber: '+1 (555) 018-4413',
    designationRole: 'staff',
    modulePermissions: [{ module: 'inventory', level: 'full' }],
  },
];

const getArg = (name) => {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
};

async function seedOperatorSettings() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run: seed scripts are for local testing only (NODE_ENV=production).');
    process.exit(1);
  }

  const email = getArg('email');
  if (!email) {
    console.error('Usage: node src/scripts/seedOperatorSettings.js --email <operator email>');
    process.exit(1);
  }

  try {
    await connectDB();

    const operator = await User.findOne({ email: email.toLowerCase().trim(), role: 'operator' });
    if (!operator) {
      throw new Error(`No operator account found with email ${email}`);
    }

    // Team members belonging to this operator's organization
    for (const member of teamMembers) {
      const existing = await User.findOne({ email: member.email });
      if (existing) {
        Object.assign(existing, { ...member, organizationOwner: operator._id });
        await existing.save();
        continue;
      }
      await User.create({
        ...member,
        role: 'operator',
        organizationOwner: operator._id,
        password: `${crypto.randomBytes(18).toString('base64url')}Aa1!`,
      });
    }

    // Whitelist the operator's own registered vendors (if any)
    const vendors = await Vendor.find({ addedBy: operator._id }).limit(2);
    const vendorWhitelisting = vendors.map((v) => ({ vendor: v._id, status: 'Preferred', addedAt: new Date() }));

    const apiKey = generateApiKey('lt_live_');

    await OperatorSettings.findOneAndUpdate(
      { operator: operator._id },
      {
        operator: operator._id,
        procurementProfile: settingsData.procurementProfile,
        materialPreferences: settingsData.materialPreferences,
        securityAccess: settingsData.securityAccess,
        priceFixing: settingsData.priceFixing,
        rbac: settingsData.rbac,
        vendorWhitelisting,
        erpIntegration: {
          integrationName: settingsData.erpIntegrationName,
          apiKeyMasked: maskApiKey(apiKey),
          apiKeyHash: hashValue(apiKey),
          apiKeyEncrypted: encrypt(apiKey),
          lastGeneratedAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log(`Seeded operator settings for ${operator.email}`);
    console.log(`  Team members linked: ${teamMembers.length}`);
    console.log(`  Whitelisted vendors: ${vendorWhitelisting.length}`);
    console.log('  ERP key generated (use "Regenerate" in the UI to obtain a copyable key).');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed operator settings:', error.message);
    process.exit(1);
  }
}

seedOperatorSettings();

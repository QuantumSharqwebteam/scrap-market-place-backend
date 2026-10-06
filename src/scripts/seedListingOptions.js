import { connectDB } from '../config/db.js';
import ListingOption from '../models/ListingOption.js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });

const optionsData = [
  // 1. Material Types
  {
    category: 'material_type',
    value: 'Soft Lead Ingots',
    label: 'Soft Lead Ingots - 99.97%',
    description: 'High purity refined secondary soft lead ingots conforming to ASTM B29.',
    defaultPurity: 99.97,
    sortOrder: 1,
  },
  {
    category: 'material_type',
    value: 'Drain Lead - Heavy',
    label: 'Drain Lead - Heavy',
    description: 'Drained industrial battery plates and heavy lead scrap with minimal antimony.',
    defaultPurity: 99.5,
    sortOrder: 2,
  },
  {
    category: 'material_type',
    value: 'Lead-Acid Batteries (Auto)',
    label: 'Lead-Acid Batteries (Auto)',
    description: 'Whole drained automotive SLI batteries for secondary smelting.',
    defaultPurity: 98.5,
    sortOrder: 3,
  },
  {
    category: 'material_type',
    value: 'Industrial VRLA / Traction Cells',
    label: 'Industrial VRLA / Traction Cells',
    description: 'Heavy duty stationary and traction lead batteries with intact plates.',
    defaultPurity: 99.2,
    sortOrder: 4,
  },
  {
    category: 'material_type',
    value: 'Secondary Lead Smelted Ingots',
    label: 'Secondary Lead Smelted Ingots',
    description: 'Secondary crude and semi-refined lead ingots ready for alloying.',
    defaultPurity: 99.9,
    sortOrder: 5,
  },
  {
    category: 'material_type',
    value: 'Lead Dross & Skimmings',
    label: 'Lead Dross & Skimmings',
    description: 'High oxide smelting by-product and surface dross residues.',
    defaultPurity: 92.0,
    sortOrder: 6,
  },
  {
    category: 'material_type',
    value: 'Cable Sheathing Lead',
    label: 'Cable Sheathing Lead',
    description: 'Stripped chemical copper-bearing or pure lead telecommunication cable coverings.',
    defaultPurity: 99.8,
    sortOrder: 7,
  },

  // 2. Packaging Types
  {
    category: 'packaging_type',
    value: 'Steel Strapped Bundles',
    label: 'Steel Strapped Bundles',
    description: 'Standard interlocking ingots secured with heavy-duty high-tensile steel straps.',
    sortOrder: 1,
  },
  {
    category: 'packaging_type',
    value: 'Shrink-wrapped Euro Pallets',
    label: 'Shrink-wrapped Euro Pallets',
    description: 'Heat-treated wooden/plastic Euro pallets shrink-wrapped to prevent weathering.',
    sortOrder: 2,
  },
  {
    category: 'packaging_type',
    value: 'Industrial Steel Drums',
    label: 'Industrial Steel Drums',
    description: 'UN-rated 55-gallon closed/open head steel drums for scrap dross and fines.',
    sortOrder: 3,
  },
  {
    category: 'packaging_type',
    value: 'Bulk Loose in Maritime Container',
    label: 'Bulk Loose in Maritime Container',
    description: 'Bulk loaded directly into lined 20ft maritime dry containers.',
    sortOrder: 4,
  },
  {
    category: 'packaging_type',
    value: 'Wooden Heavy-Duty Crates',
    label: 'Wooden Heavy-Duty Crates',
    description: 'Reinforced ISPM-15 certified export wooden crates.',
    sortOrder: 5,
  },

  // 3. Shipping Terms (Incoterms)
  {
    category: 'incoterm',
    value: 'EXW',
    label: 'EXW - Ex Works',
    description: 'Buyer arranges freight, insurance, and customs clearance from vendor facility.',
    sortOrder: 1,
  },
  {
    category: 'incoterm',
    value: 'FCA',
    label: 'FCA - Free Carrier',
    description: 'Seller delivers to specified carrier nominated by buyer at named facility.',
    sortOrder: 2,
  },
  {
    category: 'incoterm',
    value: 'FOB',
    label: 'FOB - Free on Board',
    description: 'Seller delivers goods loaded on board the vessel nominated by buyer at named port.',
    sortOrder: 3,
  },
  {
    category: 'incoterm',
    value: 'CIF',
    label: 'CIF - Cost, Insurance & Freight',
    description: 'Seller pays ocean freight and insurance to destination port of arrival.',
    sortOrder: 4,
  },
  {
    category: 'incoterm',
    value: 'DDP',
    label: 'DDP - Delivered Duty Paid',
    description: 'Seller handles transport, export/import duties, taxes, and final delivery.',
    sortOrder: 5,
  },

  // 4. Operator Settings - Default Payment Terms
  { category: 'payment_terms', value: 'Net 15', label: 'Net 15', sortOrder: 1 },
  { category: 'payment_terms', value: 'Net 30', label: 'Net 30', sortOrder: 2 },
  { category: 'payment_terms', value: 'Net 45', label: 'Net 45', sortOrder: 3 },
  { category: 'payment_terms', value: 'Net 60', label: 'Net 60', sortOrder: 4 },

  // 5. Operator Settings - Billing Currencies
  { category: 'billing_currency', value: 'INR', label: 'INR - Indian Rupee', sortOrder: 1 },

  // 6. Operator Settings - Default RBAC designation roles (used until an operator saves their own)
  { category: 'rbac_role', value: 'vendor', label: 'Vendor', sortOrder: 1 },
  { category: 'rbac_role', value: 'staff', label: 'Staff', sortOrder: 2 },
  { category: 'rbac_role', value: 'director', label: 'Director', sortOrder: 3 },
  { category: 'rbac_role', value: 'admin', label: 'Admin', sortOrder: 4 },

  // 7. Operator Settings - Default RBAC permission modules
  { category: 'rbac_module', value: 'listing', label: 'Listing', sortOrder: 1 },
  { category: 'rbac_module', value: 'settings', label: 'Settings', sortOrder: 2 },
  { category: 'rbac_module', value: 'order_tracking', label: 'Order Tracking', sortOrder: 3 },
  { category: 'rbac_module', value: 'dashboard', label: 'Dashboard', sortOrder: 4 },
  { category: 'rbac_module', value: 'vendors', label: 'Vendors', sortOrder: 5 },
  { category: 'rbac_module', value: 'marketplace', label: 'Marketplace', sortOrder: 6 },
  { category: 'rbac_module', value: 'messages', label: 'Messages', sortOrder: 7 },
  { category: 'rbac_module', value: 'purchase_history', label: 'Purchase History', sortOrder: 8 },

  // 7b. Vendor portal modules an operator can grant to a vendor company's team members
  { category: 'rbac_vendor_module', value: 'dashboard', label: 'Dashboard / Home', sortOrder: 1 },
  { category: 'rbac_vendor_module', value: 'marketplace', label: 'Marketplace', sortOrder: 2 },
  { category: 'rbac_vendor_module', value: 'order_approval', label: 'Order Approval', sortOrder: 3 },
  { category: 'rbac_vendor_module', value: 'sales_history', label: 'Sales History', sortOrder: 4 },
  { category: 'rbac_vendor_module', value: 'messages', label: 'Messages', sortOrder: 5 },
  { category: 'rbac_vendor_module', value: 'settings', label: 'Settings', sortOrder: 6 },

  // 8. Marketplace - Regions (vendors pick one when publishing a listing)
  { category: 'region', value: 'Maharashtra', label: 'Maharashtra (Mumbai/Pune)', sortOrder: 1 },
  { category: 'region', value: 'Gujarat', label: 'Gujarat (Sanand/Surat)', sortOrder: 2 },
  { category: 'region', value: 'Delhi NCR', label: 'Delhi NCR (Gurugram/Manesar)', sortOrder: 3 },
  { category: 'region', value: 'Tamil Nadu', label: 'Tamil Nadu (Chennai)', sortOrder: 4 },
  { category: 'region', value: 'Karnataka', label: 'Karnataka (Bengaluru)', sortOrder: 5 },
  { category: 'region', value: 'Rajasthan', label: 'Rajasthan (Jaipur/Bhiwadi)', sortOrder: 6 },
  { category: 'region', value: 'West Bengal', label: 'West Bengal (Kolkata/Howrah)', sortOrder: 7 },
  { category: 'region', value: 'Uttar Pradesh', label: 'Uttar Pradesh (Kanpur)', sortOrder: 8 },

  // 9. Marketplace - Lead purity grade filters (defaultPurity = minimum purity %, 0 = any)
  { category: 'purity_grade', value: 'pb_99_9', label: '99.9%', defaultPurity: 99.9, sortOrder: 1 },
  { category: 'purity_grade', value: 'pb_97', label: '97%+', defaultPurity: 97, sortOrder: 2 },
  { category: 'purity_grade', value: 'pb_95', label: '95%+', defaultPurity: 95, sortOrder: 3 },
  { category: 'purity_grade', value: 'smeltable', label: 'Smeltable', defaultPurity: 0, sortOrder: 4 },

  // 10. Compliance certification catalog (label + description shown on lot pages)
  { category: 'certification', value: 'ISO 14001', label: 'ISO 14001:2015', description: 'Environmental Management System', sortOrder: 1 },
  { category: 'certification', value: 'ISO 9001', label: 'ISO 9001:2015', description: 'Quality Management System', sortOrder: 2 },
  { category: 'certification', value: 'ISO 45001', label: 'ISO 45001:2018', description: 'Occupational Health & Safety', sortOrder: 3 },
  { category: 'certification', value: 'R2v3', label: 'R2v3 Certified', description: 'Sustainable Electronics Recycling', sortOrder: 4 },
  { category: 'certification', value: 'Hazmat Tier II', label: 'Hazmat Tier II', description: 'Safe Handling Verified', sortOrder: 5 },
  { category: 'certification', value: 'EPA Compliant', label: 'EPA Compliant', description: 'US EPA hazardous waste regulations', sortOrder: 6 },
];

async function seedListingOptions() {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error('MONGODB_URI is not defined in environment.');
    }

    await connectDB();

    for (const opt of optionsData) {
      await ListingOption.findOneAndUpdate(
        { category: opt.category, value: opt.value },
        opt,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }

    // RBAC modules are a closed set: drop any module option that is no longer seeded
    // The platform bills in Indian Rupees only: drop any other billing currency option
    const removedCurrencies = await ListingOption.deleteMany({ category: 'billing_currency', value: { $ne: 'INR' } });
    if (removedCurrencies.deletedCount) console.log(`Removed ${removedCurrencies.deletedCount} non-INR billing currency option(s).`);

    // Marketplace regions are Indian states/hubs only: drop any outdated region option
    const regionValues = optionsData.filter((o) => o.category === 'region').map((o) => o.value);
    const removedRegions = await ListingOption.deleteMany({ category: 'region', value: { $nin: regionValues } });
    if (removedRegions.deletedCount) console.log(`Removed ${removedRegions.deletedCount} outdated region option(s).`);

    const rbacModuleValues =optionsData.filter((o) => o.category === 'rbac_module').map((o) => o.value);
    const removed = await ListingOption.deleteMany({ category: 'rbac_module', value: { $nin: rbacModuleValues } });
    if (removed.deletedCount) console.log(`Removed ${removed.deletedCount} outdated RBAC module option(s).`);

    const count = await ListingOption.countDocuments();
    console.log(`Successfully seeded/updated listing options. Total in DB: ${count}`);
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed listing options:', error);
    process.exit(1);
  }
}

seedListingOptions();

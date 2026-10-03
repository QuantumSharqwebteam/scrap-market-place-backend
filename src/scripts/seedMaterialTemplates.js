import { connectDB } from '../config/db.js';
import ListingOption from '../models/ListingOption.js';
import MaterialTemplate from '../models/MaterialTemplate.js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });

// Local-testing seed only. Do not run against the live/production database.
// materialType / packagingType values must match ListingOption values (see seedListingOptions.js).
const categoryOptions = [
  { category: 'template_category', value: 'batteries', label: 'Batteries', sortOrder: 1 },
  { category: 'template_category', value: 'scrap_lead', label: 'Scrap Lead', sortOrder: 2 },
  { category: 'template_category', value: 'refined', label: 'Refined Products', sortOrder: 3 },
];

const templatesData = [
  {
    title: 'Mixed UPS Batteries',
    category: 'batteries',
    badge: 'HIGH VOL.',
    badgeTone: 'emerald',
    tags: ['99% Pb RECOVERY', 'HAZMAT CAT 8'],
    description:
      'Standard lead-acid uninterruptible power supply batteries. Pre-sorted by chemistry and size for efficient smelting.',
    minQuantityKg: 5000,
    materialType: 'Industrial VRLA / Traction Cells',
    purityGrade: 99,
    packagingType: 'Shrink-wrapped Euro Pallets',
    sortOrder: 1,
  },
  {
    title: 'High-Purity Soft Lead',
    category: 'refined',
    badge: 'PREMIUM',
    badgeTone: 'slate',
    tags: ['99.97% PURITY', 'LME GRADE'],
    description:
      'Soft lead scrap, free of excessive oxidation and impurities. Ideal for direct refining and alloying.',
    minQuantityKg: 2000,
    materialType: 'Soft Lead Ingots',
    purityGrade: 99.97,
    packagingType: 'Steel Strapped Bundles',
    sortOrder: 2,
  },
  {
    title: 'Drain Lead - Heavy',
    category: 'scrap_lead',
    badge: '',
    badgeTone: '',
    tags: ['VARYING Pb %', 'HEAVY SCRAP'],
    description: 'Dense lead pipes and architectural sheeting. Cleaned of external contaminants and fittings.',
    minQuantityKg: 10000,
    materialType: 'Drain Lead - Heavy',
    purityGrade: null,
    packagingType: 'Steel Strapped Bundles',
    sortOrder: 3,
  },
  {
    title: 'Battery Paste & Shreds',
    category: 'batteries',
    badge: '',
    badgeTone: '',
    tags: ['RAW FEEDSTOCK', 'INDUSTRIAL ONLY'],
    description: 'Post-shredder battery material including grids and paste. Sold for secondary smelting only.',
    minQuantityKg: 20000,
    materialType: 'Lead-Acid Batteries (Auto)',
    purityGrade: null,
    packagingType: 'Bulk Loose in Maritime Container',
    sortOrder: 4,
  },
  {
    title: 'Lead Cable Stripping',
    category: 'scrap_lead',
    badge: '',
    badgeTone: '',
    tags: ['97% Pb', 'UNIFORM SCRAP'],
    description: 'Stripped lead from high-voltage cables. Consistent quality and low insulation residue.',
    minQuantityKg: 15000,
    materialType: 'Cable Sheathing Lead',
    purityGrade: 97,
    packagingType: 'Wooden Heavy-Duty Crates',
    sortOrder: 5,
  },
];

async function seedMaterialTemplates() {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is not defined in environment.');
    }

    await connectDB();

    for (const opt of categoryOptions) {
      await ListingOption.findOneAndUpdate({ category: opt.category, value: opt.value }, opt, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      });
    }

    for (const tpl of templatesData) {
      await MaterialTemplate.findOneAndUpdate({ title: tpl.title }, tpl, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      });
    }

    const count = await MaterialTemplate.countDocuments();
    console.log(`Successfully seeded/updated material templates. Total in DB: ${count}`);
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed material templates:', error);
    process.exit(1);
  }
}

seedMaterialTemplates();

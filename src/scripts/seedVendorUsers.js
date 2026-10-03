import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import Lot from '../models/Lot.js';

dns.setServers(['8.8.8.8', '1.1.1.1']);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const seedVendorUsers = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('MONGO_URI is missing from environment');
      process.exit(1);
    }

    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');

    const vendors = await Vendor.find();
    console.log(`Found ${vendors.length} vendors in database.`);

    const vendorAccounts = [
      {
        email: 'vendor.apex@leadtrack.com',
        password: 'Password123!',
        name: 'Apex Recovery Lead Manager',
        companyNameMatch: 'Apex',
      },
      {
        email: 'vendor.titan@leadtrack.com',
        password: 'Password123!',
        name: 'Titan Recovery Admin',
        companyNameMatch: 'Titan',
      },
    ];

    const operatorUser = await User.findOne({ role: 'operator' });
    const operatorId = operatorUser?._id;

    for (const acc of vendorAccounts) {
      // Find matching vendor
      let vendor = vendors.find(v => 
        (v.companyName && v.companyName.toLowerCase().includes(acc.companyNameMatch.toLowerCase())) ||
        (v.vendorName && v.vendorName.toLowerCase().includes(acc.companyNameMatch.toLowerCase()))
      );

      if (!vendor) {
        console.log(`Creating vendor record for ${acc.companyNameMatch}...`);
        vendor = await Vendor.create({
          companyName: `${acc.companyNameMatch} Recovery Co.`,
          vendorName: `${acc.companyNameMatch} Recovery Co.`,
          licenseNumber: `LIC-${acc.companyNameMatch.toUpperCase()}-2026`,
          hqLocation: 'Bhiwandi Facility Yard #3, Maharashtra',
          location: 'Bhiwandi Facility Yard #3, Maharashtra',
          materialType: 'Lead-Acid Batteries',
          primaryMaterial: 'Lead-Acid Batteries',
          monthlyCapacity: 1200,
          volumeTons: 1200,
          leadManagerName: acc.name,
          secureEmail: acc.email,
          status: 'active',
          complianceStatus: 'compliant',
          complianceLabel: 'ISO 14001',
          complianceCertifications: ['ISO 14001', 'R2v3 Certified', 'EPA Compliant'],
          addedBy: operatorId,
        });
      }


      // Find or create user
      let user = await User.findOne({ email: acc.email });
      if (!user) {
        user = new User({
          fullName: acc.name,
          name: acc.name,
          jobTitle: 'Sales & Inventory Lead',
          email: acc.email,
          password: acc.password,
          role: 'vendor',
          vendor: vendor._id,
          phone: '+1 (313) 555-0199',
          isEmailVerified: true,
        });
        await user.save();
        console.log(`Created new vendor user: ${acc.email}`);
      } else {
        user.fullName = user.fullName || acc.name;
        user.jobTitle = user.jobTitle || 'Sales & Inventory Lead';
        user.role = 'vendor';
        user.vendor = vendor._id;
        user.password = acc.password; // Trigger pre-save hash
        await user.save();
        console.log(`Updated existing user to vendor role: ${acc.email} -> linked to ${vendor.companyName || vendor.vendorName}`);
      }


      // Link vendor to user
      vendor.user = user._id;
      if (!vendor.secureEmail) vendor.secureEmail = acc.email;
      await vendor.save();

      // Ensure at least 1 lot belongs to this vendor
      const lotCount = await Lot.countDocuments({ vendor: vendor._id });
      if (lotCount === 0) {
        await Lot.create({
          lotId: `#${acc.companyNameMatch.toUpperCase().slice(0, 2)}-${Math.floor(1000 + Math.random() * 9000)}`,
          title: `Batch #${Math.floor(1000 + Math.random() * 9000)} - 45 Tons Drained Industrial Battery Scrap`,
          material: 'Lead Scrap & VRLA Cells',
          description: `Direct yard secondary lead scrap. Verified assay purity and neutralised electrolyte.`,
          vendor: vendor._id,
          pricePerKg: 1.95,
          priceHistory: [{ date: new Date(), price: 1.95 }],
          quantity: 45.0,
          unit: 'MT',
          leadPurity: 99.95,
          grade: 'Grade A - Refined Secondary',
          location: vendor.location || 'Bhiwandi Facility Yard #3, Maharashtra',
          region: 'Maharashtra',
          status: 'Available',
          packagingDetails: ['Shrink-wrapped Euro pallets', 'Acid-drained and neutralised'],
        });
        console.log(`Created sample lot for vendor ${vendor.companyName || vendor.vendorName}`);
      }
    }

    console.log('Vendor user provisioning complete!');
    process.exit(0);
  } catch (err) {
    console.error('Error seeding vendor users:', err);
    process.exit(1);
  }
};

seedVendorUsers();

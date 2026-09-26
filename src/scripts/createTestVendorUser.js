import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';

dns.setServers(['8.8.8.8', '1.1.1.1']);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const createTestVendor = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('MONGO_URI is missing from environment');
      process.exit(1);
    }

    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');

    // 1. Find an existing Vendor record
    let vendor = await Vendor.findOne({
      $or: [
        { companyName: /Apex/i },
        { vendorName: /Apex/i },
      ],
    });

    if (!vendor) {
      // Find any vendor
      vendor = await Vendor.findOne();
    }

    if (!vendor) {
      console.error('No vendor found in database!');
      process.exit(1);
    }

    console.log(`Found vendor: "${vendor.companyName || vendor.vendorName}" (ID: ${vendor._id})`);

    const email = 'jimmy_vendor@gmail.com'.toLowerCase().trim();
    const password = 'Jimmy_vendor@123';
    const fullName = vendor.leadManagerName || 'Jimmy Vendor';
    const jobTitle = 'Lead Vendor Representative';

    // 2. Find or create the user
    let user = await User.findOne({ email });

    if (!user) {
      user = new User({
        fullName,
        jobTitle,
        email,
        password, // Pre-save hook will hash it with bcrypt
        role: 'vendor',
        vendor: vendor._id,
      });
      await user.save();
      console.log(`Created new Vendor user account for: ${email}`);
    } else {
      user.fullName = fullName;
      user.jobTitle = jobTitle;
      user.role = 'vendor';
      user.vendor = vendor._id;
      user.password = password; // Triggers bcrypt pre-save hash
      await user.save();
      console.log(`Updated existing user account to vendor role: ${email}`);
    }

    // 3. Link vendor.user back to this User
    vendor.user = user._id;
    await vendor.save();
    console.log(`Linked Vendor record ${vendor._id} to User ${user._id}`);

    console.log('\n--- Account Details ---');
    console.log(`Email: ${user.email}`);
    console.log(`Role: ${user.role}`);
    console.log(`Linked Vendor ID: ${user.vendor}`);
    console.log(`Linked Vendor Name: ${vendor.companyName || vendor.vendorName}`);
    console.log(`User Safe Object:`, user.toSafeObject());

    await mongoose.disconnect();
    console.log('Database disconnected. Done.');
    process.exit(0);
  } catch (error) {
    console.error('Error creating test vendor account:', error);
    process.exit(1);
  }
};

createTestVendor();

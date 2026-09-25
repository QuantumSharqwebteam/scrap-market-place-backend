import mongoose from 'mongoose';

const vendorSchema = new mongoose.Schema(
  {
    vendorName: {
      type: String,
      required: [true, 'Vendor name is required'],
      trim: true,
    },
    status: {
      type: String,
      required: [true, 'Status is required'],
      enum: {
        values: ['active', 'pending', 'inactive'],
        message: 'Status must be active, pending, or inactive',
      },
      lowercase: true,
      trim: true,
      default: 'active',
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
    },
    lastAudit: {
      type: Date,
      required: [true, 'Last audit date is required'],
    },
    complianceStatus: {
      type: String,
      required: [true, 'Compliance status is required'],
      enum: {
        values: ['compliant', 'pending', 'expired'],
        message: 'Compliance status must be compliant, pending, or expired',
      },
      lowercase: true,
      trim: true,
    },
    complianceLabel: {
      type: String,
      required: [true, 'Compliance label is required'],
      trim: true,
    },
    primaryMaterial: {
      type: String,
      required: [true, 'Primary material is required'],
      trim: true,
    },
    volumeTons: {
      type: Number,
      required: [true, 'Volume in tons is required'],
      min: [0, 'Volume must be a non-negative number'],
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Operator reference (addedBy) is required'],
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

const Vendor = mongoose.model('Vendor', vendorSchema);

export default Vendor;

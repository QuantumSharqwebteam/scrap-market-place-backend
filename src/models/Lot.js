import mongoose from 'mongoose';

const priceSnapshotSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now,
    },
    price: {
      type: Number,
      required: true,
    },
  },
  { _id: false }
);

const lotSchema = new mongoose.Schema(
  {
    lotId: {
      type: String,
      required: [true, 'Lot ID is required'],
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Lot title is required'],
      trim: true,
    },
    material: {
      type: String,
      required: [true, 'Material classification is required'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Material description is required'],
      trim: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: [true, 'Vendor reference is required'],
      index: true,
    },
    photos: {
      type: [String],
      default: [],
    },
    pricePerKg: {
      type: Number,
      required: [true, 'Price per kg is required'],
      min: [0.01, 'Price must be greater than 0'],
    },
    priceChangePercentage: {
      type: Number,
      default: 0,
    },
    priceHistory: {
      type: [priceSnapshotSchema],
      default: [],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.1, 'Quantity must be greater than 0'],
    },
    unit: {
      type: String,
      default: 'MT',
      trim: true,
    },
    leadPurity: {
      type: Number,
      default: 99.5,
      min: 0,
      max: 100,
    },
    grade: {
      type: String,
      default: 'Grade A Industrial',
      trim: true,
    },
    location: {
      type: String,
      required: [true, 'Lot location is required'],
      trim: true,
    },
    packagingDetails: {
      type: [String],
      default: [
        'Shrink-wrapped pallets (approx 1 MT each)',
        'Acid-drained and neutralised according to EPA guidelines',
        'Loaded directly into standard 20ft / 40ft maritime containers',
      ],
    },
    shippingTerms: {
      termType: {
        type: String,
        default: 'Ex-Works (EXW)',
        trim: true,
      },
      description: {
        type: String,
        default: 'Buyer arranges freight and customs clearance from vendor facility.',
        trim: true,
      },
      availablePickupDate: {
        type: Date,
        default: () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), // 3 days ahead
      },
    },
    complianceCertifications: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['Available', 'Ready for Pickup', 'In Extraction', 'Reserved', 'Sold'],
      default: 'Available',
    },
    manifestDocUrl: {
      type: String,
      default: '',
      trim: true,
    },
    viewsCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for estimated total lot value (quantity MT * 1000 kg * pricePerKg)
lotSchema.virtual('estimatedTotalValue').get(function () {
  const kg = (this.quantity || 0) * 1000;
  return Number((kg * (this.pricePerKg || 0)).toFixed(2));
});

const Lot = mongoose.model('Lot', lotSchema);

export default Lot;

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

const labAnalysisSchema = new mongoose.Schema(
  {
    fileUrl: {
      type: String,
      default: '',
      trim: true,
    },
    fileName: {
      type: String,
      default: '',
      trim: true,
    },
    fileSize: {
      type: Number,
      default: 0,
    },
    mimeType: {
      type: String,
      default: '',
      trim: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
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
    materialType: {
      type: String,
      trim: true,
    },
    description: {
      type: String,
      default: 'Certified secondary scrap material lot.',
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
    askingPricePerKg: {
      type: Number,
      min: [0.01, 'Asking price must be greater than 0'],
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
      min: [0.01, 'Quantity must be greater than 0'],
    },
    quantityMT: {
      type: Number,
      min: [0.01, 'Quantity MT must be greater than 0'],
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
    purityGrade: {
      type: Number,
      min: 0,
      max: 100,
    },
    grade: {
      type: String,
      default: 'Grade A Industrial',
      trim: true,
    },
    // Value of a ListingOption (category: region), e.g. 'north_america'
    region: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    location: {
      type: String,
      required: [true, 'Lot location is required'],
      trim: true,
    },
    pickupLocation: {
      type: String,
      trim: true,
    },
    packagingType: {
      type: String,
      default: 'Steel Strapped Bundles',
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
    availabilityDate: {
      type: Date,
    },
    labAnalysis: {
      type: labAnalysisSchema,
      default: () => ({}),
    },
    certificationAccepted: {
      type: Boolean,
      default: false,
    },
    complianceCertifications: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['Available', 'Ready for Pickup', 'In Extraction', 'Reserved', 'Sold', 'draft', 'published'],
      default: 'Available',
      index: true,
    },
    isDraft: {
      type: Boolean,
      default: false,
      index: true,
    },
    draftStep: {
      type: Number,
      default: 1,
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

// Synchronize legacy & new field aliases on save
lotSchema.pre('validate', function (next) {
  if (this.materialType && !this.material) {
    this.material = this.materialType;
  } else if (this.material && !this.materialType) {
    this.materialType = this.material;
  }

  if (this.purityGrade !== undefined && this.leadPurity === undefined) {
    this.leadPurity = this.purityGrade;
  } else if (this.leadPurity !== undefined && this.purityGrade === undefined) {
    this.purityGrade = this.leadPurity;
  }

  if (this.quantityMT !== undefined && this.quantity === undefined) {
    this.quantity = this.quantityMT;
  } else if (this.quantity !== undefined && this.quantityMT === undefined) {
    this.quantityMT = this.quantity;
  }

  if (this.askingPricePerKg !== undefined && this.pricePerKg === undefined) {
    this.pricePerKg = this.askingPricePerKg;
  } else if (this.pricePerKg !== undefined && this.askingPricePerKg === undefined) {
    this.askingPricePerKg = this.pricePerKg;
  }

  if (this.pickupLocation && !this.location) {
    this.location = this.pickupLocation;
  } else if (this.location && !this.pickupLocation) {
    this.pickupLocation = this.location;
  }

  if (this.availabilityDate) {
    if (!this.shippingTerms) this.shippingTerms = {};
    this.shippingTerms.availablePickupDate = this.availabilityDate;
  } else if (this.shippingTerms?.availablePickupDate && !this.availabilityDate) {
    this.availabilityDate = this.shippingTerms.availablePickupDate;
  }

  if (this.status === 'draft') {
    this.isDraft = true;
  } else if (this.status === 'published' || this.status === 'Available') {
    this.isDraft = false;
  }

  next();
});

// Virtual for estimated total lot value (quantity MT * 1000 kg * pricePerKg)
lotSchema.virtual('estimatedTotalValue').get(function () {
  const kg = (this.quantity || this.quantityMT || 0) * 1000;
  const price = this.pricePerKg || this.askingPricePerKg || 0;
  return Number((kg * price).toFixed(2));
});

// Alias virtual for totalEstimatedValue
lotSchema.virtual('totalEstimatedValue').get(function () {
  const kg = (this.quantity || this.quantityMT || 0) * 1000;
  const price = this.pricePerKg || this.askingPricePerKg || 0;
  return Number((kg * price).toFixed(2));
});

const Lot = mongoose.model('Lot', lotSchema);

export default Lot;

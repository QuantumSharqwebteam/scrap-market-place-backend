import mongoose from 'mongoose';

const logisticsPartnerSchema = new mongoose.Schema(
  {
    carrierName: {
      type: String,
      required: [true, 'Carrier name is required'],
      trim: true,
    },
    apiStatus: {
      type: String,
      enum: ['Connected', 'Inactive'],
      default: 'Inactive',
    },
  },
  { _id: true }
);

const approverItemSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    orderIndex: {
      type: Number,
      default: 0,
    },
  },
  { _id: true }
);

const vendorWhitelistItemSchema = new mongoose.Schema(
  {
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: true,
    },
    status: {
      type: String,
      enum: ['Preferred', 'Restricted', 'Neutral'],
      default: 'Preferred',
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const operatorSettingsSchema = new mongoose.Schema(
  {
    operator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    // 1. Procurement Profile
    procurementProfile: {
      facilityName: {
        type: String,
        default: 'Apex Recycling Plant - West Coast',
        trim: true,
      },
      procurementLimit: {
        type: Number,
        default: 250000.0,
        min: [0, 'Procurement limit must be a positive number'],
      },
      defaultPaymentTerms: {
        type: String,
        enum: ['Net 15', 'Net 30', 'Net 45', 'Net 60'],
        default: 'Net 30',
      },
      billingCurrency: {
        type: String,
        enum: ['USD', 'EUR', 'GBP', 'CAD'],
        default: 'USD',
      },
    },

    // 2. Approval Workflows
    approvalWorkflows: {
      managerSignoffThreshold: {
        type: Number,
        default: 50000.0,
        min: [0, 'Sign-off threshold must be a positive number'],
      },
      approvers: {
        type: [approverItemSchema],
        default: [],
      },
    },

    // 3. Material Preferences
    materialPreferences: {
      minimumPurity: {
        type: Number,
        default: 99.97,
        min: [0, 'Minimum purity cannot be less than 0%'],
        max: [100, 'Minimum purity cannot exceed 100%'],
      },
      targetVolume: {
        type: Number,
        default: 1200,
        min: [0, 'Target volume must be a positive number'],
      },
      lowStockAlertEnabled: {
        type: Boolean,
        default: true,
      },
      lowStockThreshold: {
        type: Number,
        default: 200,
        min: [0, 'Low stock threshold must be a positive number'],
      },
    },

    // 4. Logistics Partners
    logisticsPartners: {
      type: [logisticsPartnerSchema],
      default: [
        { carrierName: 'Global Freight Pro', apiStatus: 'Connected' },
        { carrierName: 'IronRoad Logistics', apiStatus: 'Inactive' },
      ],
    },

    // 5. Security & ERP Access
    erpIntegration: {
      integrationName: {
        type: String,
        default: 'SAP S/4HANA v2.1.8',
        trim: true,
      },
      apiKeyMasked: {
        type: String,
        default: '••••••••••••••••39A2',
      },
      apiKeyHash: {
        type: String,
        default: '',
        select: false, // Never returned in normal queries
      },
      apiKeyEncrypted: {
        type: String,
        default: '',
        select: false, // Never returned in normal queries
      },
      lastGeneratedAt: {
        type: Date,
        default: Date.now,
      },
    },

    // 6. Price Fixing
    priceFixing: {
      baseMaterialRate: {
        type: Number,
        default: 500.0,
        min: [0, 'Base material rate must be positive'],
      },
      marketAdjustment: {
        type: Number,
        default: 15.0,
        min: [-100, 'Market adjustment cannot be below -100%'],
        max: [500, 'Market adjustment exceeds allowable range'],
      },
      manualPriceOverride: {
        type: Boolean,
        default: true,
      },
    },

    // 7. Vendor Whitelisting
    vendorWhitelisting: {
      type: [vendorWhitelistItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const OperatorSettings = mongoose.model('OperatorSettings', operatorSettingsSchema);

export default OperatorSettings;

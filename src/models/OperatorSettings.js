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

const rbacRoleSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Role key is required'],
      trim: true,
      lowercase: true,
    },
    label: {
      type: String,
      required: [true, 'Role label is required'],
      trim: true,
    },
  },
  { _id: false }
);

const rbacModuleSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Module key is required'],
      trim: true,
    },
    label: {
      type: String,
      required: [true, 'Module label is required'],
      trim: true,
    },
    // Role keys that are granted access to this module
    grants: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

// Values are intentionally left empty by default. Starting values come from
// the local seed script (src/scripts/seedOperatorSettings.js), never from code.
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
        default: '',
        trim: true,
      },
      procurementLimit: {
        type: Number,
        default: null,
        min: [0, 'Procurement limit must be a positive number'],
      },
      // Validated against ListingOption (category: payment_terms)
      defaultPaymentTerms: {
        type: String,
        default: '',
      },
      // Validated against ListingOption (category: billing_currency)
      billingCurrency: {
        type: String,
        default: '',
      },
    },

    // 2. Approval Workflows
    approvalWorkflows: {
      managerSignoffThreshold: {
        type: Number,
        default: null,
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
        default: null,
        min: [0, 'Minimum purity cannot be less than 0%'],
        max: [100, 'Minimum purity cannot exceed 100%'],
      },
      targetVolume: {
        type: Number,
        default: null,
        min: [0, 'Target volume must be a positive number'],
      },
      lowStockAlertEnabled: {
        type: Boolean,
        default: false,
      },
      lowStockThreshold: {
        type: Number,
        default: null,
        min: [0, 'Low stock threshold must be a positive number'],
      },
    },

    // 4. Logistics Partners
    logisticsPartners: {
      type: [logisticsPartnerSchema],
      default: [],
    },

    // 5. Security & ERP Access
    securityAccess: {
      // Orders above this amount require a 2FA code (when 2FA is enabled)
      twoFactorThreshold: {
        type: Number,
        default: null,
        min: [0, '2FA threshold must be a positive number'],
      },
    },
    erpIntegration: {
      integrationName: {
        type: String,
        default: '',
        trim: true,
      },
      apiKeyMasked: {
        type: String,
        default: '',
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
        default: null,
      },
    },

    // 6. Price Fixing
    priceFixing: {
      baseMaterialRate: {
        type: Number,
        default: null,
        min: [0, 'Base material rate must be positive'],
      },
      marketAdjustment: {
        type: Number,
        default: null,
        min: [-100, 'Market adjustment cannot be below -100%'],
        max: [500, 'Market adjustment exceeds allowable range'],
      },
      manualPriceOverride: {
        type: Boolean,
        default: false,
      },
    },

    // 7. Vendor Whitelisting
    vendorWhitelisting: {
      type: [vendorWhitelistItemSchema],
      default: [],
    },

    // 8. RBAC Permission Matrix (module x role grants)
    rbac: {
      roles: {
        type: [rbacRoleSchema],
        default: [],
      },
      modules: {
        type: [rbacModuleSchema],
        default: [],
      },
    },
  },
  {
    timestamps: true,
  }
);

const OperatorSettings = mongoose.model('OperatorSettings', operatorSettingsSchema);

export default OperatorSettings;

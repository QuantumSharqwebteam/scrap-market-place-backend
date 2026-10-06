import mongoose from 'mongoose';

// Vendors auto-created when an operator adds a vendor member have these details filled in later
function requiresFullProfile() {
  return !this.profileIncomplete;
}

const vendorSchema = new mongoose.Schema(
  {
    // Section 1: General Information
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
    },
    vendorName: {
      type: String,
      trim: true,
    },
    licenseNumber: {
      type: String,
      required: [requiresFullProfile, 'Industrial license number is required'],
      trim: true,
    },
    hqLocation: {
      type: String,
      required: [requiresFullProfile, 'Headquarters location is required'],
      trim: true,
    },
    location: {
      type: String,
      trim: true,
    },

    // Section 2: Operational Capability
    materialType: {
      type: String,
      required: [requiresFullProfile, 'Material type is required'],
      trim: true,
    },
    primaryMaterial: {
      type: String,
      trim: true,
    },
    monthlyCapacity: {
      type: Number,
      required: [requiresFullProfile, 'Monthly extraction capacity is required'],
      min: [0, 'Monthly capacity must be a positive number'],
    },
    volumeTons: {
      type: Number,
      min: [0, 'Volume must be a positive number'],
    },

    // Section 3: Compliance Verification
    complianceCertifications: {
      type: [String],
      default: [],
    },
    complianceStatus: {
      type: String,
      enum: {
        values: ['compliant', 'pending', 'expired'],
        message: 'Compliance status must be compliant, pending, or expired',
      },
      lowercase: true,
      trim: true,
      default: 'compliant',
    },
    complianceLabel: {
      type: String,
      trim: true,
      default: 'ISO 14001',
    },
    certificationPdfUrl: {
      type: String,
      default: '',
      trim: true,
    },
    hasCertificationDocument: {
      type: Boolean,
      default: false,
    },
    lastAudit: {
      type: Date,
      default: Date.now,
    },

    // Section 4: Point of Contact
    leadManagerName: {
      type: String,
      required: [true, 'Lead manager name is required'],
      trim: true,
    },
    secureEmail: {
      type: String,
      required: [true, 'Secure email is required'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },

    // Extended Profile Details
    commissionTier: {
      type: String,
      trim: true,
      default: 'Gold - 10%',
    },
    userGroups: {
      type: [String],
      default: [],
    },
    registrationNumber: {
      type: String,
      trim: true,
      default: '',
    },
    outerId: {
      type: String,
      trim: true,
      default: '',
    },
    brandLogoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    approvalPolicyUrl: {
      type: String,
      trim: true,
      default: '',
    },
    approvalPolicyName: {
      type: String,
      trim: true,
      default: '',
    },

    // Section 5: Company Profile & Tax Identifiers
    entityName: {
      type: String,
      trim: true,
      default: '',
    },
    taxId: {
      type: String,
      trim: true,
      default: '',
    },
    headquartersAddress: {
      type: String,
      trim: true,
      default: '',
    },

    // Section 6: Facility Visual Showcase (Max 3 Images)
    facilityImages: {
      type: [String],
      default: [],
      validate: [
        (val) => val.length <= 3,
        'Cannot exceed maximum of 3 facility images',
      ],
    },

    // Section 7: Granular Certifications Ledger
    certifications: [
      {
        name: {
          type: String,
          required: [true, 'Certification name is required'],
          trim: true,
        },
        expiryDate: {
          type: Date,
          default: null,
        },
        status: {
          type: String,
          enum: {
            values: ['active', 'pending', 'expired'],
            message: 'Status must be active, pending, or expired',
          },
          default: 'pending',
          lowercase: true,
          trim: true,
        },
        documentUrl: {
          type: String,
          required: [true, 'Document URL is required'],
          trim: true,
        },
        addedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    // Section 8: Operational Preferences & Production Targets
    operationalPreferences: {
      materialYieldTargetPercent: {
        type: Number,
        default: 95.8,
      },
      plantCapacityMT: {
        type: Number,
        default: 1200,
      },
      typicalLeadPurity: {
        type: String,
        trim: true,
        default: '99.97%',
      },
    },

    // Section 9: Default Trade & Listing Terms
    listingDefaults: {
      type: [String],
      enum: {
        values: ['fobShipping', 'ddpGlobal', 'net30Payment'],
        message: 'Invalid listing default option',
      },
      default: ['fobShipping', 'net30Payment'],
    },

    // Section 10: Vendor Notification Alerts Configuration
    notificationPreferences: {
      newOrderRequests: {
        type: Boolean,
        default: true,
      },
      successfulSales: {
        type: Boolean,
        default: true,
      },
      logisticsUpdates: {
        type: Boolean,
        default: true,
      },
      priceAlerts: {
        type: Boolean,
        default: false,
      },
    },

    // True for vendors auto-created from "Add New Member" until the vendor completes their profile
    profileIncomplete: {
      type: Boolean,
      default: false,
    },

    // Status & Operator Multi-Tenant Scoping
    status: {
      type: String,
      enum: {
        values: ['active', 'pending', 'inactive'],
        message: 'Status must be active, pending, or inactive',
      },
      lowercase: true,
      trim: true,
      default: 'active',
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Operator reference (addedBy) is required'],
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Pre-save synchronization hook for field compatibility
vendorSchema.pre('save', function (next) {
  // Sync companyName and vendorName
  if (this.companyName && !this.vendorName) {
    this.vendorName = this.companyName;
  } else if (this.vendorName && !this.companyName) {
    this.companyName = this.vendorName;
  }

  // Sync hqLocation and location
  if (this.hqLocation && !this.location) {
    this.location = this.hqLocation;
  } else if (this.location && !this.hqLocation) {
    this.hqLocation = this.location;
  }

  // Sync materialType and primaryMaterial
  if (this.materialType && !this.primaryMaterial) {
    this.primaryMaterial = this.materialType;
  } else if (this.primaryMaterial && !this.materialType) {
    this.materialType = this.primaryMaterial;
  }

  // Sync monthlyCapacity and volumeTons
  if (this.monthlyCapacity !== undefined && this.volumeTons === undefined) {
    this.volumeTons = this.monthlyCapacity;
  } else if (this.volumeTons !== undefined && this.monthlyCapacity === undefined) {
    this.monthlyCapacity = this.volumeTons;
  }

  // Sync complianceLabel from certifications array if present
  if (this.complianceCertifications && this.complianceCertifications.length > 0 && !this.complianceLabel) {
    this.complianceLabel = this.complianceCertifications.join(', ');
  }

  // Flag document status if URL is provided
  if (this.certificationPdfUrl && this.certificationPdfUrl.trim()) {
    this.hasCertificationDocument = true;
  }

  next();
});

const Vendor = mongoose.model('Vendor', vendorSchema);

export default Vendor;

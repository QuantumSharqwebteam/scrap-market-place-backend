import mongoose from 'mongoose';

const listingOptionSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      required: [true, 'Option category is required'],
      enum: [
        'material_type',
        'packaging_type',
        'incoterm',
        'payment_terms',
        'billing_currency',
        'rbac_role',
        'rbac_module',
        'rbac_vendor_module',
        'region',
        'purity_grade',
        'certification',
        'template_category',
      ],
      index: true,
    },
    value: {
      type: String,
      required: [true, 'Option value is required'],
      trim: true,
    },
    label: {
      type: String,
      required: [true, 'Option label is required'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    defaultPurity: {
      type: Number,
      default: null,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for category and value
listingOptionSchema.index({ category: 1, value: 1 }, { unique: true });

const ListingOption = mongoose.model('ListingOption', listingOptionSchema);

export default ListingOption;

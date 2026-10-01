import mongoose from 'mongoose';

const offerHistorySchema = new mongoose.Schema(
  {
    proposedBy: {
      type: String,
      enum: ['operator', 'vendor'],
      required: true,
    },
    unitPricePerKg: {
      type: Number,
      required: true,
      min: [0.01, 'Unit price must be positive'],
    },
    quantityMT: {
      type: Number,
      required: true,
      min: [0.01, 'Quantity must be positive'],
    },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Amount must be positive'],
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const bidSchema = new mongoose.Schema(
  {
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: [true, 'Vendor is required'],
      index: true,
    },
    operator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Operator is required'],
      index: true,
    },
    lot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lot',
      default: null,
      index: true,
    },
    lotId: {
      type: String,
      required: [true, 'Lot / Batch ID is required'],
      trim: true,
    },
    batchTitle: {
      type: String,
      default: '',
      trim: true,
    },
    material: {
      type: String,
      required: [true, 'Material specification is required'],
      trim: true,
    },
    quantityMT: {
      type: Number,
      required: [true, 'Quantity in metric tons is required'],
      min: [0.01, 'Quantity must be greater than 0'],
    },
    unitPricePerKg: {
      type: Number,
      required: [true, 'Unit price per kg is required'],
      min: [0.01, 'Unit price must be greater than 0'],
    },
    amount: {
      type: Number,
      required: [true, 'Total amount is required'],
      min: [0, 'Amount must be positive'],
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['open', 'pending', 'countered', 'accepted', 'declined'],
        message: 'Status must be open, pending, countered, accepted, or declined',
      },
      default: 'pending',
      index: true,
    },
    currentTurn: {
      type: String,
      enum: {
        values: ['operator', 'vendor', null],
        message: 'currentTurn must be operator, vendor, or null',
      },
      default: null,
      index: true,
    },
    lastActionBy: {
      type: String,
      enum: ['operator', 'vendor'],
      default: 'vendor',
    },
    declineReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Decline reason cannot exceed 500 characters'],
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
    },
    history: {
      type: [offerHistorySchema],
      default: [],
    },
    isSeedData: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for resolvedTurn ensuring backwards compatibility for legacy records
bidSchema.virtual('resolvedTurn').get(function () {
  if (this.status === 'accepted' || this.status === 'declined') {
    return null;
  }
  if (this.currentTurn) {
    return this.currentTurn;
  }
  if (this.status === 'countered') {
    return 'vendor';
  }
  return 'operator';
});

// Pre-validate to compute amount and align history/turns
bidSchema.pre('validate', function (next) {
  if (this.quantityMT && this.unitPricePerKg) {
    this.amount = Number((this.quantityMT * 1000 * this.unitPricePerKg).toFixed(2));
  }

  // Synchronize currentTurn with status
  if (this.status === 'accepted' || this.status === 'declined') {
    this.currentTurn = null;
  } else if (!this.currentTurn) {
    this.currentTurn = this.status === 'countered' ? 'vendor' : 'operator';
  }

  // Ensure first offer history entry exists on initialization
  if (this.isNew && (!this.history || this.history.length === 0) && this.unitPricePerKg && this.quantityMT) {
    this.history = [
      {
        proposedBy: this.lastActionBy || 'vendor',
        unitPricePerKg: this.unitPricePerKg,
        quantityMT: this.quantityMT,
        amount: this.amount,
        notes: this.notes || '',
        createdAt: this.createdAt || new Date(),
      },
    ];
  }

  next();
});

export const Bid = mongoose.model('Bid', bidSchema);
export default Bid;

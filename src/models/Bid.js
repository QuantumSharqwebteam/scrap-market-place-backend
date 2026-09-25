import mongoose from 'mongoose';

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
      default: 'USD',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'accepted', 'declined', 'countered'],
        message: 'Status must be pending, accepted, declined, or countered',
      },
      default: 'pending',
      index: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Pre-validate to ensure amount is computed if missing
bidSchema.pre('validate', function (next) {
  if (this.quantityMT && this.unitPricePerKg && !this.amount) {
    this.amount = Number((this.quantityMT * 1000 * this.unitPricePerKg).toFixed(2));
  }
  next();
});

export const Bid = mongoose.model('Bid', bidSchema);
export default Bid;

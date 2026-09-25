import mongoose from 'mongoose';

const trackingEventSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      required: true,
      trim: true,
    },
    note: {
      type: String,
      default: '',
      trim: true,
    },
    location: {
      type: String,
      default: '',
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: [true, 'Order ID is required'],
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    operator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Operator is required'],
      index: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: [true, 'Vendor is required'],
      index: true,
    },
    commodity: {
      type: String,
      required: [true, 'Commodity specification is required'],
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.01, 'Quantity must be greater than 0'],
    },
    unit: {
      type: String,
      default: 'MT',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['On the Way', 'Delivered', 'Processing', 'Awaiting Docs'],
        message: 'Status must be On the Way, Delivered, Processing, or Awaiting Docs',
      },
      default: 'Processing',
      index: true,
    },
    expectedDate: {
      type: Date,
      default: null,
    },
    value: {
      type: Number,
      required: [true, 'Order value is required'],
      min: [0, 'Value must be a positive number'],
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
    },
    bid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bid',
      default: null,
    },
    manifestDocUrl: {
      type: String,
      default: '',
      trim: true,
    },
    uploadedDocUrl: {
      type: String,
      default: '',
      trim: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    trackingHistory: {
      type: [trackingEventSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Pre-validate hook to generate sequential/unique order ID if omitted
orderSchema.pre('validate', function (next) {
  if (!this.orderId) {
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    this.orderId = `#ORD-${randomNum}`;
  }
  if (!this.trackingHistory || this.trackingHistory.length === 0) {
    this.trackingHistory = [
      {
        status: this.status || 'Processing',
        note: 'Order initiated in procurement pipeline',
        location: 'Origin Facility',
        timestamp: new Date(),
      },
    ];
  }
  next();
});

export const Order = mongoose.model('Order', orderSchema);
export default Order;


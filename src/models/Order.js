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
    purity: {
      type: Number,
      default: 98.5,
      min: [0, 'Purity must be between 0 and 100%'],
      max: [100, 'Purity cannot exceed 100%'],
    },
    buyerName: {
      type: String,
      default: '',
      trim: true,
    },
    unit: {
      type: String,
      default: 'MT',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: [
          'Completed',
          'Delivered',
          'In-Transit',
          'On the Way',
          'Dispatched',
          'Processing',
          'Cancelled',
          'Awaiting Docs',
        ],
        message: 'Status must be Completed, Delivered, In-Transit, On the Way, Dispatched, Processing, Cancelled, or Awaiting Docs',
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
    // Logistics Snapshot 5-Step Timeline Fields
    purityVerifiedAt: {
      type: Date,
      default: null,
      index: true,
    },
    pickupScheduledAt: {
      type: Date,
      default: null,
      index: true,
    },
    pickupDate: {
      type: Date,
      default: null,
    },
    inTransitAt: {
      type: Date,
      default: null,
      index: true,
    },
    currentLocation: {
      type: String,
      default: '',
      trim: true,
    },
    deliveredAt: {
      type: Date,
      default: null,
      index: true,
    },
    trackingHistory: {
      type: [trackingEventSchema],
      default: [],
    },
    // When the offer behind this order was accepted
    finalizedAt: { type: Date, default: null },
    // Manifest details (optional; anything left empty is shown as "not recorded")
    batchId: { type: String, default: '', trim: true },
    grade: { type: String, default: '', trim: true },
    packingDetails: { type: String, default: '', trim: true },
    originFacility: { type: String, default: '', trim: true },
    carrierName: { type: String, default: '', trim: true },
    driverName: { type: String, default: '', trim: true },
    vehicleId: { type: String, default: '', trim: true },
    destinationFacilityName: { type: String, default: '', trim: true },
    destinationAddress: { type: String, default: '', trim: true },
    arrivalWindowStart: { type: Date, default: null },
    arrivalWindowEnd: { type: Date, default: null },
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


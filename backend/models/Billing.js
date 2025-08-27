const mongoose = require('mongoose');

const BillingSchema = new mongoose.Schema({
  restaurantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Restaurant",
    required: true
  },
  stripeCustomerId: {
    type: String,
    required: true
  },
  month: {
    type: String,
    required: true // e.g., "2025-08"
  },
  totalOrders: {
    type: Number,
    required: true,
    min: 0
  },
  amountDue: {
    type: Number,
    required: true,
    min: 0 // totalOrders * ₹1
  },
  currency: {
    type: String,
    default: 'inr'
  },
  isPaid: {
    type: Boolean,
    default: false
  },
  paidAt: Date,
  invoiceUrl: String,
  stripeInvoiceId: String,
  stripePaymentId: String,
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'cancelled'],
    default: 'pending'
  },
  dueDate: Date,
  notes: String,
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Update timestamp on save
BillingSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Compound unique index for restaurant and month
BillingSchema.index({ restaurantId: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('Billing', BillingSchema);
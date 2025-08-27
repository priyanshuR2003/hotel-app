const mongoose = require('mongoose');

const BillSchema = new mongoose.Schema({
  restaurantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Restaurant",
    required: true
  },
  tableId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Table",
    required: true
  },
  billNumber: {
    type: String,
    unique: true,
    required: true
  },
  orders: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "Order"
  }],
  subtotal: {
    type: Number,
    required: true,
    min: 0
  },
  taxes: {
    cgst: {
      rate: { type: Number, default: 2.5 },
      amount: { type: Number, default: 0 }
    },
    sgst: {
      rate: { type: Number, default: 2.5 },
      amount: { type: Number, default: 0 }
    }
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0
  },
  isClosed: {
    type: Boolean,
    default: false
  },
  closedAt: Date,
  paymentMethod: {
    type: String,
    enum: ["cash", "card", "upi"]
  },
  customerDetails: {
    name: String,
    phone: String,
    email: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Generate bill number before saving
BillSchema.pre('save', async function(next) {
  if (this.isNew) {
    const count = await this.constructor.countDocuments({ restaurantId: this.restaurantId });
    this.billNumber = `BILL-${Date.now()}-${count + 1}`;
  }
  next();
});

// Index for better query performance
BillSchema.index({ restaurantId: 1, isClosed: 1 });
BillSchema.index({ tableId: 1 });

module.exports = mongoose.model('Bill', BillSchema);
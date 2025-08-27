const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({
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
  orderNumber: {
    type: String,
    unique: true,
    required: true
  },
  items: [{
    menuItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MenuItem",
      required: true
    },
    name: {
      type: String,
      required: true
    },
    price: {
      type: Number,
      required: true
    },
    qty: {
      type: Number,
      required: true,
      min: 1
    },
    specialInstructions: String
  }],
  totalAmount: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ["pending", "accepted", "rejected", "in_kitchen", "ready", "served"],
    default: "pending"
  },
  rejectReason: String,
  visitorSessionId: String,
  customerName: String,
  customerPhone: String,
  estimatedTime: Number, // minutes
  actualTime: Number, // minutes
  paymentMethod: {
    type: String,
    enum: ["cash", "card", "upi", "pending"],
    default: "pending"
  },
  billId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Bill"
  },
  statusHistory: [{
    status: String,
    timestamp: {
      type: Date,
      default: Date.now
    },
    note: String
  }],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Generate order number before saving
OrderSchema.pre('save', async function(next) {
  if (this.isNew) {
    const count = await this.constructor.countDocuments({ restaurantId: this.restaurantId });
    this.orderNumber = `ORD-${Date.now()}-${count + 1}`;
  }
  this.updatedAt = Date.now();
  next();
});

// Index for better query performance
OrderSchema.index({ restaurantId: 1, status: 1 });
OrderSchema.index({ tableId: 1, createdAt: -1 });
OrderSchema.index({ orderNumber: 1 });

module.exports = mongoose.model('Order', OrderSchema);
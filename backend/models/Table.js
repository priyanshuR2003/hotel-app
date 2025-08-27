const mongoose = require('mongoose');

const TableSchema = new mongoose.Schema({
  restaurantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Restaurant",
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ["active", "inactive"],
    default: "active"
  },
  qrCodeUrl: {
    type: String,
    required: true
  },
  isVirtual: {
    type: Boolean,
    default: false
  },
  capacity: {
    type: Number,
    min: 1,
    default: 4
  },
  location: String,
  isOccupied: {
    type: Boolean,
    default: false
  },
  currentBillId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Bill"
  },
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
TableSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Compound index for restaurant tables
TableSchema.index({ restaurantId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Table', TableSchema);
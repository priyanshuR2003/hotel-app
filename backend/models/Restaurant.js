const mongoose = require('mongoose');

const RestaurantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  address: {
    type: String,
    trim: true
  },
  timings: {
    type: String,
    trim: true
  },
  numberOfTables: {
    type: Number,
    min: 1,
    default: 1
  },
  status: {
    type: String,
    enum: ["pending", "approved", "suspended"],
    default: "pending"
  },
  owner: {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    email: {
      type: String,
      required: true
    }
  },
  stripeCustomerId: String,
  logo: String,
  phone: String,
  cuisine: [String],
  description: String,
  socialLinks: {
    website: String,
    facebook: String,
    instagram: String,
    twitter: String
  },
  settings: {
    acceptOrders: {
      type: Boolean,
      default: true
    },
    autoAcceptOrders: {
      type: Boolean,
      default: false
    },
    orderTimeLimit: {
      type: Number,
      default: 30 // minutes
    }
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
RestaurantSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Index for better query performance
RestaurantSchema.index({ status: 1 });
RestaurantSchema.index({ 'owner.userId': 1 });

module.exports = mongoose.model('Restaurant', RestaurantSchema);
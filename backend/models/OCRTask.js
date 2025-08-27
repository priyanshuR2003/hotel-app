const mongoose = require('mongoose');

const OCRTaskSchema = new mongoose.Schema({
  restaurantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Restaurant",
    required: true
  },
  fileUrl: {
    type: String,
    required: true
  },
  fileName: String,
  fileType: String,
  fileSize: Number,
  rawOCRText: String,
  aiStructuredOutput: mongoose.Schema.Types.Mixed,
  processingSteps: [{
    step: String,
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed']
    },
    startTime: Date,
    endTime: Date,
    error: String
  }],
  status: {
    type: String,
    enum: ["pending_review", "approved", "rejected", "processing", "failed"],
    default: "processing"
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  reviewNotes: String,
  extractedItemsCount: {
    type: Number,
    default: 0
  },
  approvedItemsCount: {
    type: Number,
    default: 0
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
OCRTaskSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Index for better query performance
OCRTaskSchema.index({ restaurantId: 1, status: 1 });

module.exports = mongoose.model('OCRTask', OCRTaskSchema);
const mongoose = require('mongoose');

const ReviewSchema = new mongoose.Schema({
    foodId: { type: Number, required: true, default: 0 }, // Matches numeric id when available
    foodName: { type: String, trim: true, default: '' }, // Reliable match across Menu _id / id
    orderId: { type: String, trim: true, default: '' },  // Links review to a specific delivered order
    userName: { type: String, required: true, trim: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: '' },
    isVerifiedPurchase: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

ReviewSchema.index({ orderId: 1, foodName: 1, userName: 1 });
ReviewSchema.index({ foodName: 1 });
ReviewSchema.index({ foodId: 1 });

module.exports = mongoose.model('Review', ReviewSchema);

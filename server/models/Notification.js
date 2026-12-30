const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    type: {
        type: String,
        enum: ['order', 'ticket', 'refund', 'wallet', 'offer', 'delivery', 'system'],
        default: 'system',
        index: true,
    },
    relatedOrderId: { type: String, default: null },
    relatedTicketId: { type: String, default: null },
    relatedRefundId: { type: String, default: null },
    route: { type: String, default: 'home' },
    isRead: { type: Boolean, default: false, index: true },
}, { timestamps: true });

notificationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);

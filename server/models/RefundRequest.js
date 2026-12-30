const mongoose = require('mongoose');

const REFUND_STATUSES = [
    'Requested',
    'Under Review',
    'Approved',
    'Rejected',
    'Processing',
    'Completed',
];

const refundHistorySchema = new mongoose.Schema({
    status: { type: String, enum: REFUND_STATUSES, required: true },
    note: { type: String, trim: true, default: '' },
    actor: { type: String, trim: true, default: 'Customer' },
    timestamp: { type: Date, default: Date.now },
}, { _id: false });

const refundAuditLogSchema = new mongoose.Schema({
    action: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, trim: true, default: 'admin' },
    details: { type: String, trim: true, default: '' },
    timestamp: { type: Date, default: Date.now },
}, { _id: false });

const refundRequestSchema = new mongoose.Schema({
    refundId: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, required: true, trim: true },
    orderId: { type: String, required: true, trim: true, index: true },
    ticketId: { type: String, trim: true, default: null, index: true },
    originalOrderAmount: { type: Number, required: true, min: 0 },
    requestedAmount: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    paymentMethod: { type: String, trim: true, default: 'COD' },
    transactionReference: { type: String, trim: true, default: '' },
    status: { type: String, enum: REFUND_STATUSES, default: 'Requested', index: true },
    rejectionReason: { type: String, trim: true, default: '' },
    adminNote: { type: String, trim: true, default: '' },
    processedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    history: { type: [refundHistorySchema], default: [] },
    auditLog: { type: [refundAuditLogSchema], default: [] },
}, { timestamps: true });

refundRequestSchema.statics.REFUND_STATUSES = REFUND_STATUSES;

module.exports = mongoose.model('RefundRequest', refundRequestSchema);

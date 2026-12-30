const mongoose = require('mongoose');

const ISSUE_CATEGORIES = [
    'Missing Item',
    'Wrong Item Delivered',
    'Food Quality Issue',
    'Damaged Packaging',
    'Late Delivery',
    'Order Not Delivered',
    'Payment Deducted but Order Not Confirmed',
    'Other Issues',
];

const RESOLUTIONS = ['Refund', 'Replacement', 'Support Assistance'];
const TICKET_STATUSES = ['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'];

const attachmentSchema = new mongoose.Schema({
    name: { type: String, trim: true, default: 'evidence.jpg' },
    mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    size: { type: Number, required: true, max: 2 * 1024 * 1024 },
    dataUrl: { type: String, required: true },
}, { _id: false });

const messageSchema = new mongoose.Schema({
    senderRole: { type: String, enum: ['customer', 'support'], required: true },
    senderName: { type: String, required: true, trim: true },
    message: { type: String, trim: true, default: '', maxlength: 2000 },
    attachments: { type: [attachmentSchema], default: [] },
    createdAt: { type: Date, default: Date.now },
});

const timelineEventSchema = new mongoose.Schema({
    event: { type: String, required: true, trim: true },
    note: { type: String, trim: true, default: '' },
    actor: { type: String, trim: true, default: 'System' },
    timestamp: { type: Date, default: Date.now },
}, { _id: false });

const internalNoteSchema = new mongoose.Schema({
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, required: true, trim: true },
    authorRole: { type: String, trim: true, default: 'admin' },
    note: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
});

const auditLogSchema = new mongoose.Schema({
    action: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, trim: true, default: 'admin' },
    details: { type: String, trim: true, default: '' },
    timestamp: { type: Date, default: Date.now },
}, { _id: false });

const supportTicketSchema = new mongoose.Schema({
    ticketId: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, required: true, trim: true },
    orderId: { type: String, trim: true, default: null, index: true },
    restaurantId: { type: String, trim: true, default: null },
    restaurantName: { type: String, trim: true, default: 'FoodExpress' },
    issueCategory: { type: String, enum: ISSUE_CATEGORIES, required: true },
    subject: { type: String, trim: true, default: '' },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    attachments: { type: [attachmentSchema], default: [] },
    requestedResolution: { type: String, enum: RESOLUTIONS, default: 'Support Assistance' },
    status: { type: String, enum: TICKET_STATUSES, default: 'Open', index: true },
    assignedAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    assignedAgentName: { type: String, trim: true, default: '' },
    adminResponse: { type: String, trim: true, default: '' },
    messages: { type: [messageSchema], default: [] },
    timeline: { type: [timelineEventSchema], default: [] },
    internalNotes: { type: [internalNoteSchema], default: [] },
    auditLog: { type: [auditLogSchema], default: [] },
    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    reopenedCount: { type: Number, default: 0 },
}, { timestamps: true });

supportTicketSchema.statics.ISSUE_CATEGORIES = ISSUE_CATEGORIES;
supportTicketSchema.statics.RESOLUTIONS = RESOLUTIONS;
supportTicketSchema.statics.TICKET_STATUSES = TICKET_STATUSES;

module.exports = mongoose.model('SupportTicket', supportTicketSchema);

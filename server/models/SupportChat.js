const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
    name: { type: String, trim: true, default: 'image.jpg' },
    mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    size: { type: Number, required: true, max: 2 * 1024 * 1024 },
    dataUrl: { type: String, required: true },
}, { _id: false });

const chatMessageSchema = new mongoose.Schema({
    senderRole: { type: String, enum: ['customer', 'agent'], required: true },
    senderName: { type: String, required: true, trim: true },
    senderId: { type: String, required: true },
    text: { type: String, trim: true, default: '', maxlength: 2000 },
    attachment: { type: attachmentSchema, default: null },
    status: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
    createdAt: { type: Date, default: Date.now },
});

const supportChatSchema = new mongoose.Schema({
    conversationId: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, required: true, trim: true },
    orderId: { type: String, trim: true, default: null },
    subject: { type: String, trim: true, default: 'Support Chat', maxlength: 140 },
    status: { type: String, enum: ['active', 'ended'], default: 'active', index: true },
    messages: { type: [chatMessageSchema], default: [] },
    endedAt: { type: Date, default: null },
    endedBy: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('SupportChat', supportChatSchema);

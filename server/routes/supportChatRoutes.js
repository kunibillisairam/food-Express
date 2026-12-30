const express = require('express');
const mongoose = require('mongoose');
const SupportChat = require('../models/SupportChat');
const { requireAuth } = require('../utils/authToken');

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const generateConversationId = async () => {
    const latest = await SupportChat.findOne({}, 'conversationId')
        .sort({ createdAt: -1 })
        .lean();

    let nextNum = 10001;
    if (latest?.conversationId) {
        const match = String(latest.conversationId).match(/CHAT-(\d+)/);
        if (match) nextNum = Math.max(10001, Number(match[1]) + 1);
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = `CHAT-${nextNum + attempt}`;
        const exists = await SupportChat.exists({ conversationId: candidate });
        if (!exists) return candidate;
    }
    return `CHAT-${Date.now().toString().slice(-6)}`;
};

const validateAttachment = (raw) => {
    if (!raw) return { valid: true, attachment: null };
    const mimeType = String(raw.mimeType || '').toLowerCase();
    const dataUrl = String(raw.dataUrl || '');
    const size = Number(raw.size || 0);
    const name = String(raw.name || 'image.jpg').trim().slice(0, 100);

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return { valid: false, message: 'Only JPEG, PNG, and WEBP images are allowed.' };
    }
    if (!dataUrl.startsWith(`data:${mimeType};base64,`)) {
        return { valid: false, message: 'Invalid image attachment format.' };
    }
    const base64Part = dataUrl.split(',')[1] || '';
    const approxBytes = Math.ceil((base64Part.length * 3) / 4);
    if (approxBytes > MAX_FILE_BYTES || size > MAX_FILE_BYTES) {
        return { valid: false, message: 'Image attachment must be 2 MB or smaller.' };
    }
    return {
        valid: true,
        attachment: { name, mimeType, size: size > 0 ? size : approxBytes, dataUrl },
    };
};

const isStaffRole = (authUser) =>
    Boolean(authUser && ['admin', 'support'].includes(String(authUser.role || '').toLowerCase()));

const canAccessConversation = (conv, authUser) => {
    if (!conv || !authUser) return false;
    return String(conv.userId) === String(authUser.id) || isStaffRole(authUser);
};

// Factory accepts live Socket.IO namespace + real onlineAgents Set
module.exports = function createSupportChatRouter({ supportIo, onlineAgents }) {
    const router = express.Router();
    router.use(requireAuth);

    // GET /api/support/chat/availability -> REAL connected support agent count
    router.get('/availability', (req, res) => {
        const count = onlineAgents ? onlineAgents.size : 0;
        res.json({
            success: true,
            available: count > 0,
            onlineAgents: count,
        });
    });

    // GET /api/support/chat/my-conversations -> Customer's own conversations (admin/support see all)
    router.get('/my-conversations', async (req, res) => {
        try {
            const filter = isStaffRole(req.authUser)
                ? {}
                : { userId: req.authUser.id };
            const conversations = await SupportChat.find(filter)
                .sort({ updatedAt: -1, createdAt: -1 })
                .lean();
            return res.json({ success: true, conversations });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Failed to load conversations.', error: err.message });
        }
    });

    // POST /api/support/chat/conversations -> Start a new conversation
    router.post('/conversations', async (req, res) => {
        try {
            const { orderId = null, subject = 'Support Chat', initialMessage = '' } = req.body || {};
            const conversationId = await generateConversationId();
            const cleanText = String(initialMessage || '').trim().slice(0, 2000);
            const cleanSubject = String(subject || 'Support Chat').trim().slice(0, 140) || 'Support Chat';

            const initialMessages = cleanText
                ? [{
                    senderRole: isStaffRole(req.authUser) ? 'agent' : 'customer',
                    senderName: req.authUser.username,
                    senderId: String(req.authUser.id),
                    text: cleanText,
                    attachment: null,
                    status: 'sent',
                    createdAt: new Date(),
                }]
                : [];

            const conv = await SupportChat.create({
                conversationId,
                userId: req.authUser.id,
                userName: req.authUser.username,
                orderId: orderId ? String(orderId).trim().slice(0, 64) : null,
                subject: cleanSubject,
                status: 'active',
                messages: initialMessages,
            });

            if (supportIo) {
                supportIo.to('agents').emit('new-conversation', conv.toObject());
            }

            return res.status(201).json({
                success: true,
                conversation: conv.toObject(),
            });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Could not start conversation.', error: err.message });
        }
    });

    // GET /api/support/chat/conversations/:conversationId -> Owner or admin only
    router.get('/conversations/:conversationId', async (req, res) => {
        try {
            const key = String(req.params.conversationId || '').trim();
            let conv = await SupportChat.findOne({ conversationId: key }).lean();
            if (!conv && mongoose.Types.ObjectId.isValid(key)) {
                conv = await SupportChat.findById(key).lean();
            }
            if (!conv) {
                return res.status(404).json({ success: false, message: 'Conversation not found.' });
            }
            if (!canAccessConversation(conv, req.authUser)) {
                return res.status(403).json({ success: false, message: 'Access denied.' });
            }
            return res.json({ success: true, conversation: conv });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Failed to load conversation.', error: err.message });
        }
    });

    // POST /api/support/chat/conversations/:conversationId/messages -> REST fallback / attachment upload
    router.post('/conversations/:conversationId/messages', async (req, res) => {
        try {
            const key = String(req.params.conversationId || '').trim();
            const { text = '', attachment = null } = req.body || {};
            const cleanText = String(text || '').trim();
            const attCheck = validateAttachment(attachment);
            if (!attCheck.valid) {
                return res.status(400).json({ success: false, message: attCheck.message });
            }
            if (!cleanText && !attCheck.attachment) {
                return res.status(400).json({ success: false, message: 'Message text or image is required.' });
            }
            if (cleanText.length > 2000) {
                return res.status(400).json({ success: false, message: 'Message must be 2000 characters or fewer.' });
            }

            const conv = await SupportChat.findOne({ conversationId: key });
            if (!conv) {
                return res.status(404).json({ success: false, message: 'Conversation not found.' });
            }
            if (!canAccessConversation(conv, req.authUser)) {
                return res.status(403).json({ success: false, message: 'Access denied.' });
            }
            if (conv.status === 'ended') {
                return res.status(400).json({ success: false, message: 'This conversation has ended. Start a new chat.' });
            }

            const senderRole = isStaffRole(req.authUser) ? 'agent' : 'customer';
            const msg = {
                senderRole,
                senderName: req.authUser.username,
                senderId: String(req.authUser.id),
                text: cleanText,
                attachment: attCheck.attachment,
                status: 'delivered',
                createdAt: new Date(),
            };
            conv.messages.push(msg);
            await conv.save();

            const savedMsg = conv.messages[conv.messages.length - 1];
            if (supportIo) {
                supportIo.to(conv.conversationId).emit('new-message', {
                    conversationId: conv.conversationId,
                    message: savedMsg,
                });
                supportIo.to('agents').emit('conversation-activity', {
                    conversationId: conv.conversationId,
                    message: savedMsg,
                });
            }

            return res.status(201).json({ success: true, message: savedMsg, conversation: conv });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Failed to send message.', error: err.message });
        }
    });

    // PATCH /api/support/chat/conversations/:conversationId/read -> Mark other party's messages read
    router.patch('/conversations/:conversationId/read', async (req, res) => {
        try {
            const key = String(req.params.conversationId || '').trim();
            const conv = await SupportChat.findOne({ conversationId: key });
            if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found.' });
            if (!canAccessConversation(conv, req.authUser)) {
                return res.status(403).json({ success: false, message: 'Access denied.' });
            }

            const readerRole = isStaffRole(req.authUser) ? 'agent' : 'customer';
            let changed = false;
            conv.messages.forEach(m => {
                if (m.senderRole !== readerRole && m.status !== 'read') {
                    m.status = 'read';
                    changed = true;
                }
            });
            if (changed) {
                conv.markModified('messages');
                await conv.save();
                if (supportIo) {
                    supportIo.to(conv.conversationId).emit('messages-read', {
                        conversationId: conv.conversationId,
                        readerRole,
                    });
                }
            }
            return res.json({ success: true, updated: changed });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Failed to update read status.', error: err.message });
        }
    });

    // PATCH /api/support/chat/conversations/:conversationId/end -> End conversation
    router.patch('/conversations/:conversationId/end', async (req, res) => {
        try {
            const key = String(req.params.conversationId || '').trim();
            const conv = await SupportChat.findOne({ conversationId: key });
            if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found.' });
            if (!canAccessConversation(conv, req.authUser)) {
                return res.status(403).json({ success: false, message: 'Access denied.' });
            }

            conv.status = 'ended';
            conv.endedAt = new Date();
            conv.endedBy = req.authUser.username;
            await conv.save();

            if (supportIo) {
                supportIo.to(conv.conversationId).emit('conversation-ended', {
                    conversationId: conv.conversationId,
                    endedAt: conv.endedAt,
                    endedBy: conv.endedBy,
                });
            }

            return res.json({ success: true, conversation: conv });
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Failed to end conversation.', error: err.message });
        }
    });

    return router;
};

module.exports.validateAttachment = validateAttachment;
module.exports.canAccessConversation = canAccessConversation;

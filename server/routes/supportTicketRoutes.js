const express = require('express');
const mongoose = require('mongoose');
const SupportTicket = require('../models/SupportTicket');
const SupportFeedback = require('../models/SupportFeedback');
const Order = require('../models/Order');
const { requireAuth } = require('../utils/authToken');
const { emitToAdmins, notifyAdmins } = require('../services/realtime');

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

const generateTicketId = async () => {
    const latest = await SupportTicket.findOne({}, 'ticketId')
        .sort({ createdAt: -1 })
        .lean();

    let nextNum = 10001;
    if (latest?.ticketId) {
        const match = String(latest.ticketId).match(/TKT-(\d+)/);
        if (match) {
            nextNum = Math.max(10001, Number(match[1]) + 1);
        }
    }

    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = `TKT-${nextNum + attempt}`;
        const exists = await SupportTicket.exists({ ticketId: candidate });
        if (!exists) return candidate;
    }
    return `TKT-${Date.now().toString().slice(-6)}`;
};

const validateAttachments = (rawList) => {
    if (!Array.isArray(rawList) || rawList.length === 0) {
        return { valid: true, attachments: [] };
    }
    if (rawList.length > MAX_ATTACHMENTS) {
        return { valid: false, message: `You can attach up to ${MAX_ATTACHMENTS} evidence images.` };
    }

    const clean = [];
    for (const file of rawList) {
        const mimeType = String(file?.mimeType || '').toLowerCase();
        const dataUrl = String(file?.dataUrl || '');
        const size = Number(file?.size || 0);
        const name = String(file?.name || 'evidence.jpg').trim().slice(0, 100);

        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
            return { valid: false, message: 'Only JPEG, PNG, and WEBP images are allowed.' };
        }
        if (!dataUrl.startsWith(`data:${mimeType};base64,`)) {
            return { valid: false, message: 'Invalid image data format.' };
        }
        const base64Part = dataUrl.split(',')[1] || '';
        const approxBytes = Math.ceil((base64Part.length * 3) / 4);
        if (approxBytes > MAX_FILE_BYTES || size > MAX_FILE_BYTES) {
            return { valid: false, message: 'Each evidence image must be 2 MB or smaller.' };
        }

        clean.push({
            name,
            mimeType,
            size: size > 0 ? size : approxBytes,
            dataUrl,
        });
    }

    return { valid: true, attachments: clean };
};

// Backfill real-only timeline entries for older tickets created before Phase 3
const normalizeTicketForResponse = (ticketObj) => {
    if (!ticketObj) return ticketObj;
    const timeline = Array.isArray(ticketObj.timeline) ? [...ticketObj.timeline] : [];
    if (timeline.length === 0 && ticketObj.createdAt) {
        timeline.push({
            event: 'Complaint Submitted',
            note: ticketObj.issueCategory || 'Support request created',
            actor: ticketObj.userName || 'Customer',
            timestamp: ticketObj.createdAt,
        });
        if (ticketObj.adminResponse) {
            timeline.push({
                event: 'Support Response',
                note: 'Support team responded to your request',
                actor: 'FoodExpress Support',
                timestamp: ticketObj.updatedAt || ticketObj.createdAt,
            });
        }
        if (ticketObj.status === 'Resolved' || ticketObj.status === 'Closed') {
            timeline.push({
                event: ticketObj.status,
                note: `Ticket marked as ${ticketObj.status}`,
                actor: 'FoodExpress Support',
                timestamp: ticketObj.updatedAt || ticketObj.createdAt,
            });
        }
    }
    const { internalNotes: _internal, auditLog: _audit, ...safeTicket } = ticketObj;
    return {
        ...safeTicket,
        messages: Array.isArray(ticketObj.messages) ? ticketObj.messages : [],
        timeline: timeline.sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0)),
    };
};

// All routes require authentication
router.use(requireAuth);

// POST /api/support/tickets -> Create a new support ticket
router.post('/', async (req, res) => {
    try {
        const {
            orderId,
            restaurantId = null,
            restaurantName = 'FoodExpress',
            issueCategory,
            subject = '',
            description = '',
            attachments = [],
            requestedResolution = 'Support Assistance',
        } = req.body || {};

        const cleanCategory = String(issueCategory || '').trim();
        if (!SupportTicket.ISSUE_CATEGORIES.includes(cleanCategory)) {
            return res.status(400).json({ success: false, message: 'Please select a valid issue category.' });
        }

        const cleanDesc = String(description || '').trim();
        if (cleanDesc.length < 10) {
            return res.status(400).json({ success: false, message: 'Please describe the issue in at least 10 characters.' });
        }
        if (cleanDesc.length > 2000) {
            return res.status(400).json({ success: false, message: 'Description must be 2000 characters or fewer.' });
        }

        const cleanResolution = SupportTicket.RESOLUTIONS.includes(requestedResolution)
            ? requestedResolution
            : 'Support Assistance';

        const attCheck = validateAttachments(attachments);
        if (!attCheck.valid) {
            return res.status(400).json({ success: false, message: attCheck.message });
        }

        let verifiedOrderId = null;
        if (orderId && String(orderId).trim()) {
            const rawOrderId = String(orderId).trim();
            let orderDoc = null;
            if (mongoose.Types.ObjectId.isValid(rawOrderId)) {
                orderDoc = await Order.findById(rawOrderId).lean();
            }
            if (!orderDoc) {
                orderDoc = await Order.findOne({ orderId: rawOrderId }).lean();
            }
            if (!orderDoc) {
                return res.status(404).json({ success: false, message: 'Selected order was not found.' });
            }
            if (String(orderDoc.userName || '').trim().toLowerCase() !== String(req.authUser.username || '').trim().toLowerCase()) {
                return res.status(403).json({ success: false, message: 'You can only report issues for your own orders.' });
            }
            verifiedOrderId = String(orderDoc._id);
        }

        const ticketId = await generateTicketId();
        const now = new Date();
        const ticket = await SupportTicket.create({
            ticketId,
            userId: req.authUser.id,
            userName: req.authUser.username,
            orderId: verifiedOrderId,
            restaurantId: restaurantId ? String(restaurantId).trim().slice(0, 64) : null,
            restaurantName: String(restaurantName || 'FoodExpress').trim().slice(0, 100) || 'FoodExpress',
            issueCategory: cleanCategory,
            subject: String(subject || '').trim().slice(0, 160) || `${cleanCategory}${verifiedOrderId ? ` • Order #${verifiedOrderId.slice(-6).toUpperCase()}` : ''}`,
            description: cleanDesc,
            attachments: attCheck.attachments,
            requestedResolution: cleanResolution,
            status: 'Open',
            messages: [],
            timeline: [
                {
                    event: 'Complaint Submitted',
                    note: `${cleanCategory} (${cleanResolution})`,
                    actor: req.authUser.username,
                    timestamp: now,
                },
                {
                    event: 'Ticket Received',
                    note: `Ticket ${ticketId} has been logged in our support queue.`,
                    actor: 'FoodExpress Support',
                    timestamp: new Date(now.getTime() + 500),
                },
            ],
        });

        const safeTicket = normalizeTicketForResponse(ticket.toObject());
        emitToAdmins('ticket:new', { ticket: safeTicket });
        notifyAdmins({
            title: `New Support Ticket ${safeTicket.ticketId}`,
            message: `${safeTicket.userName} reported "${safeTicket.issueCategory}"`,
            type: 'ticket',
            relatedTicketId: safeTicket.ticketId,
            relatedOrderId: safeTicket.orderId || null,
            route: 'admin-orders',
        });

        return res.status(201).json({
            success: true,
            message: `Support ticket ${ticket.ticketId} submitted successfully.`,
            ticket: safeTicket,
        });
    } catch (err) {
        console.error('[SupportTicket Create Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to submit support ticket.', error: err.message });
    }
});

// GET /api/support/tickets/my-tickets -> Logged-in customer's tickets only
router.get('/my-tickets', async (req, res) => {
    try {
        const tickets = await SupportTicket.find({ userId: req.authUser.id })
            .select('-internalNotes -auditLog')
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();
        return res.json({
            success: true,
            tickets: tickets.map(normalizeTicketForResponse),
        });
    } catch (err) {
        console.error('[SupportTicket List Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to fetch support tickets.', error: err.message });
    }
});

// GET /api/support/tickets/:ticketId -> Owner-only ticket detail
router.get('/:ticketId', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        let ticket = await SupportTicket.findOne({ ticketId: key }).select('-internalNotes -auditLog').lean();
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key).select('-internalNotes -auditLog').lean();
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'Access denied to this support ticket.' });
        }
        return res.json({ success: true, ticket: normalizeTicketForResponse(ticket) });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load support ticket.', error: err.message });
    }
});

// POST /api/support/tickets/:ticketId/reply -> Customer reply + optional evidence upload (owner only)
router.post('/:ticketId/reply', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        const { message = '', attachments = [] } = req.body || {};
        const cleanMsg = String(message || '').trim();

        const attCheck = validateAttachments(attachments);
        if (!attCheck.valid) {
            return res.status(400).json({ success: false, message: attCheck.message });
        }
        if (!cleanMsg && attCheck.attachments.length === 0) {
            return res.status(400).json({ success: false, message: 'Please type a reply or attach an evidence photo.' });
        }
        if (cleanMsg.length > 2000) {
            return res.status(400).json({ success: false, message: 'Reply must be 2000 characters or fewer.' });
        }

        let ticket = await SupportTicket.findOne({ ticketId: key });
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key);
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'You can only reply to your own tickets.' });
        }
        if (ticket.status === 'Closed') {
            return res.status(400).json({ success: false, message: 'This ticket is closed. Reopen it to send a reply.' });
        }

        const now = new Date();
        ticket.messages.push({
            senderRole: 'customer',
            senderName: req.authUser.username,
            message: cleanMsg,
            attachments: attCheck.attachments,
            createdAt: now,
        });

        ticket.timeline.push({
            event: 'Customer Reply',
            note: cleanMsg
                ? `${cleanMsg.slice(0, 80)}${cleanMsg.length > 80 ? '...' : ''}`
                : `Uploaded ${attCheck.attachments.length} additional evidence photo(s).`,
            actor: req.authUser.username,
            timestamp: now,
        });

        if (ticket.status === 'Waiting for Customer') {
            ticket.status = 'In Progress';
        }

        await ticket.save();
        const safeReplyTicket = normalizeTicketForResponse(ticket.toObject());
        emitToAdmins('ticket:message', {
            ticketId: safeReplyTicket.ticketId,
            ticket: safeReplyTicket,
            senderRole: 'customer',
        });
        notifyAdmins({
            title: `Customer Reply • ${safeReplyTicket.ticketId}`,
            message: cleanMsg ? cleanMsg.slice(0, 120) : 'Customer uploaded new evidence.',
            type: 'ticket',
            relatedTicketId: safeReplyTicket.ticketId,
            route: 'admin-orders',
        });
        return res.json({
            success: true,
            message: 'Reply sent to FoodExpress Support.',
            ticket: safeReplyTicket,
        });
    } catch (err) {
        console.error('[SupportTicket Reply Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to send reply.', error: err.message });
    }
});

// PATCH /api/support/tickets/:ticketId/reopen -> Reopen a Resolved/Closed ticket with reason (owner only)
router.patch('/:ticketId/reopen', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        const reason = String(req.body?.reason || '').trim();

        let ticket = await SupportTicket.findOne({ ticketId: key });
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key);
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'You can only reopen your own tickets.' });
        }
        if (!['Resolved', 'Closed'].includes(ticket.status)) {
            return res.status(400).json({ success: false, message: 'Only Resolved or Closed tickets can be reopened.' });
        }
        if (reason.length < 5) {
            return res.status(400).json({ success: false, message: 'Please provide a brief reason (at least 5 characters) to reopen.' });
        }

        const now = new Date();
        ticket.status = 'Open';
        ticket.reopenedCount = Number(ticket.reopenedCount || 0) + 1;
        ticket.messages.push({
            senderRole: 'customer',
            senderName: req.authUser.username,
            message: `Ticket reopened: ${reason}`,
            attachments: [],
            createdAt: now,
        });
        ticket.timeline.push({
            event: 'Ticket Reopened',
            note: reason.slice(0, 160),
            actor: req.authUser.username,
            timestamp: now,
        });
        await ticket.save();
        const safeReopenTicket = normalizeTicketForResponse(ticket.toObject());
        emitToAdmins('ticket:reopened', { ticket: safeReopenTicket });
        notifyAdmins({
            title: `Ticket Reopened • ${safeReopenTicket.ticketId}`,
            message: `${req.authUser.username}: ${reason.slice(0, 100)}`,
            type: 'ticket',
            relatedTicketId: safeReopenTicket.ticketId,
            route: 'admin-orders',
        });

        return res.json({
            success: true,
            message: `Ticket ${ticket.ticketId} has been reopened.`,
            ticket: safeReopenTicket,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to reopen ticket.', error: err.message });
    }
});

// GET /api/support/tickets/:ticketId/feedback -> Fetch customer's submitted feedback for a ticket
router.get('/:ticketId/feedback', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        let ticket = await SupportTicket.findOne({ ticketId: key }).select('-internalNotes -auditLog').lean();
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key).select('-internalNotes -auditLog').lean();
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'Access denied to this ticket feedback.' });
        }
        const feedback = await SupportFeedback.findOne({ ticketId: ticket.ticketId }).lean();
        return res.json({ success: true, feedback: feedback || null });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load feedback.', error: err.message });
    }
});

// POST /api/support/tickets/:ticketId/feedback -> Rate resolved/closed ticket (duplicate prevented)
router.post('/:ticketId/feedback', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        let ticket = await SupportTicket.findOne({ ticketId: key });
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key);
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'You can only rate your own support tickets.' });
        }
        if (!['Resolved', 'Closed'].includes(ticket.status)) {
            return res.status(400).json({ success: false, message: 'Feedback can only be submitted after a ticket is resolved.' });
        }

        const existing = await SupportFeedback.findOne({ ticketId: ticket.ticketId }).lean();
        if (existing) {
            return res.status(409).json({
                success: false,
                message: 'You have already submitted feedback for this ticket.',
                feedback: existing,
            });
        }

        const parseStar = (v) => {
            const n = Number(v);
            return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
        };

        const overallRating = parseStar(req.body?.overallRating);
        const responseQualityRating = parseStar(req.body?.responseQualityRating);
        const resolutionRating = parseStar(req.body?.resolutionRating);
        const comment = String(req.body?.comment || '').trim().slice(0, 1000);

        if (!overallRating || !responseQualityRating || !resolutionRating) {
            return res.status(400).json({
                success: false,
                message: 'Please provide 1–5 star ratings for overall support, response quality, and issue resolution.'
            });
        }

        const feedback = await SupportFeedback.create({
            ticketId: ticket.ticketId,
            userId: req.authUser.id,
            userName: req.authUser.username,
            issueCategory: ticket.issueCategory || 'Other Issues',
            overallRating,
            responseQualityRating,
            resolutionRating,
            comment,
        });

        ticket.timeline.push({
            event: 'Customer Feedback Submitted',
            note: `Rated ${overallRating}/5 stars`,
            actor: req.authUser.username,
            timestamp: new Date(),
        });
        await ticket.save();

        return res.status(201).json({
            success: true,
            message: 'Thank you for rating FoodExpress Support!',
            feedback,
        });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ success: false, message: 'Feedback has already been submitted for this ticket.' });
        }
        console.error('[SupportFeedback Create Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to submit feedback.', error: err.message });
    }
});

module.exports = router;

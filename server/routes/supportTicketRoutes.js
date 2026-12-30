const express = require('express');
const mongoose = require('mongoose');
const SupportTicket = require('../models/SupportTicket');
const Order = require('../models/Order');
const { requireAuth } = require('../utils/authToken');

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

// Generate sequential unique Ticket ID (e.g. TKT-10001)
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

    // Double-check uniqueness in case of simultaneous submissions
    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = `TKT-${nextNum + attempt}`;
        const exists = await SupportTicket.exists({ ticketId: candidate });
        if (!exists) return candidate;
    }
    return `TKT-${Date.now().toString().slice(-6)}`;
};

// Validate & sanitize base64 image attachments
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
        // Estimate decoded byte size from base64 length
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

// All routes require valid authentication
router.use(requireAuth);

// POST /api/support/tickets -> Create a new support ticket for an order or general inquiry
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

        // Verify ownership if an orderId is supplied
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
        });

        return res.status(201).json({
            success: true,
            message: `Support ticket ${ticket.ticketId} submitted successfully.`,
            ticket,
        });
    } catch (err) {
        console.error('[SupportTicket Create Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to submit support ticket.', error: err.message });
    }
});

// GET /api/support/tickets/my-tickets -> Fetch only the logged-in customer's tickets
router.get('/my-tickets', async (req, res) => {
    try {
        const tickets = await SupportTicket.find({ userId: req.authUser.id })
            .sort({ createdAt: -1 })
            .lean();
        return res.json({ success: true, tickets });
    } catch (err) {
        console.error('[SupportTicket List Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to fetch support tickets.', error: err.message });
    }
});

// GET /api/support/tickets/:ticketId -> Fetch single ticket (owner only)
router.get('/:ticketId', async (req, res) => {
    try {
        const key = String(req.params.ticketId || '').trim();
        let ticket = await SupportTicket.findOne({ ticketId: key }).lean();
        if (!ticket && mongoose.Types.ObjectId.isValid(key)) {
            ticket = await SupportTicket.findById(key).lean();
        }
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }
        if (String(ticket.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'Access denied to this support ticket.' });
        }
        return res.json({ success: true, ticket });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load support ticket.', error: err.message });
    }
});

// PATCH /api/support/tickets/:ticketId/reopen -> Reopen a Resolved or Closed ticket (owner only)
router.patch('/:ticketId/reopen', async (req, res) => {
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
            return res.status(403).json({ success: false, message: 'You can only reopen your own tickets.' });
        }
        if (!['Resolved', 'Closed'].includes(ticket.status)) {
            return res.status(400).json({ success: false, message: 'Only Resolved or Closed tickets can be reopened.' });
        }

        ticket.status = 'Open';
        ticket.reopenedCount = Number(ticket.reopenedCount || 0) + 1;
        await ticket.save();

        return res.json({
            success: true,
            message: `Ticket ${ticket.ticketId} has been reopened.`,
            ticket,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to reopen ticket.', error: err.message });
    }
});

module.exports = router;

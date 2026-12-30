const express = require('express');
const mongoose = require('mongoose');
const RefundRequest = require('../models/RefundRequest');
const Order = require('../models/Order');
const SupportTicket = require('../models/SupportTicket');
const { requireAuth } = require('../utils/authToken');
const { emitToAdmins, notifyAdmins } = require('../services/realtime');

const router = express.Router();

const generateRefundId = async () => {
    const latest = await RefundRequest.findOne({}, 'refundId')
        .sort({ createdAt: -1 })
        .lean();

    let nextNum = 10001;
    if (latest?.refundId) {
        const match = String(latest.refundId).match(/RFD-(\d+)/);
        if (match) nextNum = Math.max(10001, Number(match[1]) + 1);
    }

    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = `RFD-${nextNum + attempt}`;
        const exists = await RefundRequest.exists({ refundId: candidate });
        if (!exists) return candidate;
    }
    return `RFD-${Date.now().toString().slice(-6)}`;
};

router.use(requireAuth);

// POST /api/support/refunds -> Submit a refund request for admin review (NEVER auto-completed)
router.post('/', async (req, res) => {
    try {
        const {
            orderId,
            requestedAmount,
            reason = '',
            ticketId = null,
            transactionReference = '',
        } = req.body || {};

        const rawOrderId = String(orderId || '').trim();
        if (!rawOrderId) {
            return res.status(400).json({ success: false, message: 'Please select an order for this refund request.' });
        }

        let orderDoc = null;
        if (mongoose.Types.ObjectId.isValid(rawOrderId)) {
            orderDoc = await Order.findById(rawOrderId).lean();
        }
        if (!orderDoc) {
            orderDoc = await Order.findOne({ orderId: rawOrderId }).lean();
        }
        if (!orderDoc) {
            return res.status(404).json({ success: false, message: 'Order not found.' });
        }
        if (String(orderDoc.userName || '').trim().toLowerCase() !== String(req.authUser.username || '').trim().toLowerCase()) {
            return res.status(403).json({ success: false, message: 'You can only request refunds for your own orders.' });
        }

        const originalOrderAmount = Number(orderDoc.totalAmount || 0);
        const amount = Number(requestedAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ success: false, message: 'Requested refund amount must be greater than ₹0.' });
        }
        if (amount > originalOrderAmount) {
            return res.status(400).json({
                success: false,
                message: `Requested refund amount cannot exceed the original order amount (₹${originalOrderAmount}).`
            });
        }

        const cleanReason = String(reason || '').trim();
        if (cleanReason.length < 10) {
            return res.status(400).json({ success: false, message: 'Please provide a refund reason (at least 10 characters).' });
        }
        if (cleanReason.length > 1000) {
            return res.status(400).json({ success: false, message: 'Reason must be 1000 characters or fewer.' });
        }

        const verifiedOrderId = String(orderDoc._id);

        // Prevent duplicate open refund requests for the same order
        const existingActive = await RefundRequest.findOne({
            userId: req.authUser.id,
            orderId: verifiedOrderId,
            status: { $in: ['Requested', 'Under Review', 'Approved', 'Processing'] },
        }).lean();
        if (existingActive) {
            return res.status(409).json({
                success: false,
                message: `An active refund request (${existingActive.refundId}) already exists for this order.`
            });
        }

        // Verify optional linked support ticket ownership
        let verifiedTicketId = null;
        if (ticketId && String(ticketId).trim()) {
            const cleanTkt = String(ticketId).trim();
            const tktDoc = await SupportTicket.findOne({ ticketId: cleanTkt }).lean();
            if (!tktDoc) {
                return res.status(404).json({ success: false, message: 'Linked support ticket not found.' });
            }
            if (String(tktDoc.userId) !== String(req.authUser.id)) {
                return res.status(403).json({ success: false, message: 'You can only link your own support tickets.' });
            }
            verifiedTicketId = tktDoc.ticketId;
        }

        const refundId = await generateRefundId();
        const now = new Date();
        const refund = await RefundRequest.create({
            refundId,
            userId: req.authUser.id,
            userName: req.authUser.username,
            orderId: verifiedOrderId,
            ticketId: verifiedTicketId,
            originalOrderAmount,
            requestedAmount: Math.round(amount * 100) / 100,
            reason: cleanReason,
            paymentMethod: String(orderDoc.paymentMethod || 'COD').toUpperCase(),
            transactionReference: String(transactionReference || orderDoc.transactionId || '').trim().slice(0, 120),
            status: 'Requested', // Never auto-completed — awaits admin review & verification
            history: [
                {
                    status: 'Requested',
                    note: 'Refund request submitted for admin review. No automated gateway refund is processed without verification.',
                    actor: req.authUser.username,
                    timestamp: now,
                },
            ],
        });

        emitToAdmins('refund:requested', { refund: refund.toObject ? refund.toObject() : refund });
        notifyAdmins({
            title: `New Refund Request • ${refund.refundId}`,
            message: `${req.authUser.username} requested ₹${refund.requestedAmount} refund`,
            type: 'refund',
            relatedRefundId: refund.refundId,
            relatedOrderId: refund.orderId,
            route: 'admin-orders',
        });

        return res.status(201).json({
            success: true,
            message: `Refund request ${refund.refundId} submitted for admin review.`,
            refund,
        });
    } catch (err) {
        console.error('[Refund Create Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to submit refund request.', error: err.message });
    }
});

// GET /api/support/refunds/my-refunds -> Customer's own refund requests only
router.get('/my-refunds', async (req, res) => {
    try {
        const refunds = await RefundRequest.find({ userId: req.authUser.id })
            .select('-auditLog')
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();
        return res.json({ success: true, refunds });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to fetch refund requests.', error: err.message });
    }
});

// GET /api/support/refunds/:refundId -> Owner-only detail
router.get('/:refundId', async (req, res) => {
    try {
        const key = String(req.params.refundId || '').trim();
        let refund = await RefundRequest.findOne({ refundId: key }).select('-auditLog').lean();
        if (!refund && mongoose.Types.ObjectId.isValid(key)) {
            refund = await RefundRequest.findById(key).select('-auditLog').lean();
        }
        if (!refund) {
            return res.status(404).json({ success: false, message: 'Refund request not found.' });
        }
        if (String(refund.userId) !== String(req.authUser.id)) {
            return res.status(403).json({ success: false, message: 'Access denied to this refund request.' });
        }
        return res.json({ success: true, refund });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load refund request.', error: err.message });
    }
});

module.exports = router;

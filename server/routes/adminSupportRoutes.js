const express = require('express');
const mongoose = require('mongoose');
const admin = require('firebase-admin');
const SupportTicket = require('../models/SupportTicket');
const SupportFeedback = require('../models/SupportFeedback');
const RefundRequest = require('../models/RefundRequest');
const User = require('../models/User');
const Order = require('../models/Order');
const { requireAdminOrSupport } = require('../utils/authToken');

const router = express.Router();

// Strictly protect ALL admin support endpoints against customer access
router.use(requireAdminOrSupport);

const ALLOWED_TICKET_TRANSITIONS = {
    'Open': ['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'],
    'In Progress': ['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'],
    'Waiting for Customer': ['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'],
    'Resolved': ['Open', 'In Progress', 'Resolved', 'Closed'],
    'Closed': ['Open', 'Closed'],
};

const ALLOWED_REFUND_TRANSITIONS = {
    'Requested': ['Under Review', 'Approved', 'Rejected'],
    'Under Review': ['Approved', 'Rejected'],
    'Approved': ['Processing', 'Rejected', 'Completed'],
    'Processing': ['Completed', 'Rejected'],
    'Rejected': ['Under Review'],
    'Completed': [], // Terminal — cannot alter completed refund
};

const ACTIVE_REFUND_STATUSES = ['Requested', 'Under Review', 'Approved', 'Processing'];

const findTicketByKey = async (key, lean = false) => {
    const clean = String(key || '').trim();
    const query = SupportTicket.findOne({ ticketId: clean });
    let doc = lean ? await query.lean() : await query;
    if (!doc && mongoose.Types.ObjectId.isValid(clean)) {
        const idQuery = SupportTicket.findById(clean);
        doc = lean ? await idQuery.lean() : await idQuery;
    }
    return doc;
};

const findRefundByKey = async (key, lean = false) => {
    const clean = String(key || '').trim();
    const query = RefundRequest.findOne({ refundId: clean });
    let doc = lean ? await query.lean() : await query;
    if (!doc && mongoose.Types.ObjectId.isValid(clean)) {
        const idQuery = RefundRequest.findById(clean);
        doc = lean ? await idQuery.lean() : await idQuery;
    }
    return doc;
};

const pushAudit = (doc, authUser, action, details = '') => {
    if (!Array.isArray(doc.auditLog)) doc.auditLog = [];
    doc.auditLog.push({
        action,
        actorId: mongoose.Types.ObjectId.isValid(authUser.id) ? authUser.id : null,
        actorName: authUser.username,
        actorRole: authUser.role,
        details: String(details || '').slice(0, 500),
        timestamp: new Date(),
    });
};

// Best-effort real FCM push notification for ticket / refund updates (respects user prefs)
const notifyCustomer = async (userId, title, body, data = {}) => {
    try {
        if (!userId || !admin.apps || admin.apps.length === 0) return;
        const target = await User.findById(userId)
            .select('fcmTokens fcmToken notificationPreferences')
            .lean();
        if (!target) return;
        if (target.notificationPreferences?.push?.orders === false) return;

        const tokens = Array.from(new Set([
            ...(Array.isArray(target.fcmTokens) ? target.fcmTokens : []),
            ...(target.fcmToken ? [target.fcmToken] : []),
        ].filter(Boolean)));
        if (tokens.length === 0) return;

        await admin.messaging().sendEachForMulticast({
            tokens,
            notification: { title, body },
            data: Object.fromEntries(
                Object.entries({ url: '/#support-tickets', ...data }).map(([k, v]) => [k, String(v)])
            ),
        });
    } catch (err) {
        console.warn('[Support Push Notification Warning]', err.message);
    }
};

// GET /api/admin/support/overview -> Real MongoDB KPIs & analytics
router.get('/overview', async (req, res) => {
    try {
        const [tickets, refunds, staffUsers] = await Promise.all([
            SupportTicket.find({}, 'ticketId issueCategory status createdAt updatedAt resolvedAt closedAt assignedAgentName auditLog').lean(),
            RefundRequest.find({}, 'refundId status requestedAmount originalOrderAmount createdAt updatedAt auditLog').lean(),
            User.find({ role: { $in: ['admin', 'support'] }, isBlocked: { $ne: true } }, 'username email role').lean(),
        ]);

        const totalTickets = tickets.length;
        const openTickets = tickets.filter((t) => t.status === 'Open').length;
        const inProgressTickets = tickets.filter((t) => t.status === 'In Progress').length;
        const waitingTickets = tickets.filter((t) => t.status === 'Waiting for Customer').length;
        const resolvedTickets = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;
        const closedTickets = tickets.filter((t) => t.status === 'Closed').length;
        const pendingRefunds = refunds.filter((r) => ACTIVE_REFUND_STATUSES.includes(r.status)).length;
        const pendingRefundAmount = refunds
            .filter((r) => ACTIVE_REFUND_STATUSES.includes(r.status))
            .reduce((sum, r) => sum + (Number(r.requestedAmount) || 0), 0);

        // Average resolution time in hours from actual resolved/closed tickets
        const resolutionDurationsHrs = tickets
            .filter((t) => t.status === 'Resolved' || t.status === 'Closed')
            .map((t) => {
                const start = new Date(t.createdAt).getTime();
                const end = new Date(t.resolvedAt || t.closedAt || t.updatedAt || t.createdAt).getTime();
                return end > start ? (end - start) / (1000 * 60 * 60) : 0;
            })
            .filter((h) => Number.isFinite(h) && h >= 0);

        const avgResolutionHours = resolutionDurationsHrs.length > 0
            ? Math.round((resolutionDurationsHrs.reduce((a, b) => a + b, 0) / resolutionDurationsHrs.length) * 10) / 10
            : null;

        // Tickets by Category
        const categoryCounts = {};
        for (const cat of SupportTicket.ISSUE_CATEGORIES) categoryCounts[cat] = 0;
        for (const t of tickets) {
            categoryCounts[t.issueCategory] = (categoryCounts[t.issueCategory] || 0) + 1;
        }
        const ticketsByCategory = Object.entries(categoryCounts)
            .map(([name, count]) => ({ name, shortName: name.length > 16 ? `${name.slice(0, 14)}…` : name, count }))
            .filter((c) => c.count > 0 || totalTickets === 0);

        // Tickets by Status
        const statusCounts = {};
        for (const st of SupportTicket.TICKET_STATUSES) statusCounts[st] = 0;
        for (const t of tickets) {
            statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
        }
        const ticketsByStatus = Object.entries(statusCounts)
            .map(([name, count]) => ({ name, count }));

        // Daily ticket volume (last 7 days, real dates)
        const now = new Date();
        const dailyVolume = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            const nextD = new Date(d);
            nextD.setDate(nextD.getDate() + 1);

            const dayTickets = tickets.filter((t) => {
                const ts = new Date(t.createdAt).getTime();
                return ts >= d.getTime() && ts < nextD.getTime();
            });
            const resolved = dayTickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;
            dailyVolume.push({
                label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
                tickets: dayTickets.length,
                resolved,
                active: dayTickets.length - resolved,
            });
        }

        // Weekly ticket volume (last 4 weeks, real dates)
        const weeklyVolume = [];
        for (let w = 3; w >= 0; w--) {
            const end = new Date(now);
            end.setHours(23, 59, 59, 999);
            end.setDate(end.getDate() - w * 7);
            const start = new Date(end);
            start.setHours(0, 0, 0, 0);
            start.setDate(start.getDate() - 6);

            const wkTickets = tickets.filter((t) => {
                const ts = new Date(t.createdAt).getTime();
                return ts >= start.getTime() && ts <= end.getTime();
            });
            const resolved = wkTickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;
            weeklyVolume.push({
                label: `Wk ${4 - w}`,
                range: `${start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
                tickets: wkTickets.length,
                resolved,
                active: wkTickets.length - resolved,
            });
        }

        // Combined recent audit log across tickets & refunds
        const combinedAudit = [];
        for (const t of tickets) {
            for (const entry of (t.auditLog || [])) {
                combinedAudit.push({
                    entityType: 'Ticket',
                    entityId: t.ticketId,
                    ...entry,
                });
            }
        }
        for (const r of refunds) {
            for (const entry of (r.auditLog || [])) {
                combinedAudit.push({
                    entityType: 'Refund',
                    entityId: r.refundId,
                    ...entry,
                });
            }
        }
        combinedAudit.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

        return res.json({
            success: true,
            kpis: {
                totalTickets,
                openTickets,
                inProgressTickets,
                waitingTickets,
                resolvedTickets,
                closedTickets,
                pendingRefunds,
                pendingRefundAmount: Math.round(pendingRefundAmount * 100) / 100,
                avgResolutionHours,
            },
            charts: {
                ticketsByCategory,
                ticketsByStatus,
                dailyVolume,
                weeklyVolume,
            },
            agents: staffUsers.map((u) => ({
                id: String(u._id),
                username: u.username,
                email: u.email,
                role: u.role,
            })),
            recentAuditLog: combinedAudit.slice(0, 60),
        });
    } catch (err) {
        console.error('[Admin Support Overview Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to load support overview.', error: err.message });
    }
});

// GET /api/admin/support/tickets -> Filterable list of all customer tickets
router.get('/tickets', async (req, res) => {
    try {
        const { search = '', category = 'All', status = 'All' } = req.query || {};
        const query = {};

        if (category && category !== 'All') {
            query.issueCategory = String(category).trim();
        }
        if (status && status !== 'All') {
            query.status = String(status).trim();
        }
        const cleanSearch = String(search || '').trim();
        if (cleanSearch) {
            const safeRegex = new RegExp(cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            query.$or = [
                { ticketId: safeRegex },
                { orderId: safeRegex },
                { userName: safeRegex },
                { restaurantName: safeRegex },
            ];
        }

        const tickets = await SupportTicket.find(query)
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();

        return res.json({ success: true, tickets });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to fetch tickets.', error: err.message });
    }
});

// GET /api/admin/support/tickets/:ticketId -> Full ticket + customer + order details
router.get('/tickets/:ticketId', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, true);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const [customer, order] = await Promise.all([
            ticket.userId
                ? User.findById(ticket.userId, 'username email phone role walletBalance isBlocked createdAt').lean()
                : null,
            ticket.orderId
                ? (mongoose.Types.ObjectId.isValid(ticket.orderId)
                    ? Order.findById(ticket.orderId).lean()
                    : Order.findOne({ orderId: ticket.orderId }).lean())
                : null,
        ]);

        return res.json({ success: true, ticket, customer, order });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load ticket details.', error: err.message });
    }
});

// PATCH /api/admin/support/tickets/:ticketId/assign -> Assign ticket to a support agent
router.patch('/tickets/:ticketId/assign', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, false);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const agentId = String(req.body?.agentId || '').trim();
        if (!agentId) {
            const prev = ticket.assignedAgentName || 'Unassigned';
            ticket.assignedAgentId = null;
            ticket.assignedAgentName = '';
            pushAudit(ticket, req.authUser, 'Ticket Unassigned', `Removed assignee (was ${prev})`);
            await ticket.save();
            return res.json({ success: true, message: 'Ticket unassigned.', ticket });
        }

        if (!mongoose.Types.ObjectId.isValid(agentId)) {
            return res.status(400).json({ success: false, message: 'Invalid agent ID.' });
        }
        const agent = await User.findById(agentId, 'username role isBlocked').lean();
        if (!agent || agent.isBlocked || !['admin', 'support'].includes(String(agent.role || '').toLowerCase())) {
            return res.status(400).json({ success: false, message: 'Selected user is not an active admin or support agent.' });
        }

        ticket.assignedAgentId = agent._id;
        ticket.assignedAgentName = agent.username;
        ticket.timeline.push({
            event: 'Assigned to Support Agent',
            note: `Assigned to ${agent.username}`,
            actor: req.authUser.username,
            timestamp: new Date(),
        });
        pushAudit(ticket, req.authUser, 'Ticket Assigned', `Assigned to ${agent.username} (${agent.role})`);
        await ticket.save();

        return res.json({ success: true, message: `Assigned to ${agent.username}.`, ticket });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to assign ticket.', error: err.message });
    }
});

// PATCH /api/admin/support/tickets/:ticketId/status -> Validated status transition
router.patch('/tickets/:ticketId/status', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, false);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const nextStatus = String(req.body?.status || '').trim();
        const note = String(req.body?.note || '').trim().slice(0, 500);
        if (!SupportTicket.TICKET_STATUSES.includes(nextStatus)) {
            return res.status(400).json({ success: false, message: 'Invalid ticket status.' });
        }

        const currentStatus = ticket.status;
        const allowed = ALLOWED_TICKET_TRANSITIONS[currentStatus] || [];
        if (!allowed.includes(nextStatus)) {
            return res.status(400).json({
                success: false,
                message: `Cannot transition ticket from "${currentStatus}" to "${nextStatus}".`
            });
        }

        const now = new Date();
        ticket.status = nextStatus;
        if (nextStatus === 'Resolved' && !ticket.resolvedAt) ticket.resolvedAt = now;
        if (nextStatus === 'Closed') {
            ticket.closedAt = now;
            if (!ticket.resolvedAt) ticket.resolvedAt = now;
        }
        if (nextStatus === 'Open' || nextStatus === 'In Progress') {
            if (currentStatus === 'Resolved' || currentStatus === 'Closed') {
                ticket.reopenedCount = Number(ticket.reopenedCount || 0) + 1;
            }
        }

        ticket.timeline.push({
            event: nextStatus === 'Resolved' ? 'Resolved' : `Status: ${nextStatus}`,
            note: note || `Status updated from ${currentStatus} to ${nextStatus}.`,
            actor: `${req.authUser.username} (Support)`,
            timestamp: now,
        });
        pushAudit(
            ticket,
            req.authUser,
            'Ticket Status Changed',
            `${currentStatus} → ${nextStatus}${note ? ` | Note: ${note}` : ''}`
        );
        await ticket.save();
        notifyCustomer(
            ticket.userId,
            `Ticket ${ticket.ticketId} Updated`,
            `Your support ticket status is now ${nextStatus}.`,
            { ticketId: ticket.ticketId, url: '/#support-tickets' }
        );

        return res.json({ success: true, message: `Ticket status updated to ${nextStatus}.`, ticket });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to update ticket status.', error: err.message });
    }
});

// POST /api/admin/support/tickets/:ticketId/reply -> Send customer-visible support response
router.post('/tickets/:ticketId/reply', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, false);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const cleanMsg = String(req.body?.message || '').trim();
        const markWaiting = Boolean(req.body?.markWaiting);
        if (!cleanMsg) {
            return res.status(400).json({ success: false, message: 'Response message cannot be empty.' });
        }
        if (cleanMsg.length > 2000) {
            return res.status(400).json({ success: false, message: 'Message must be 2000 characters or fewer.' });
        }

        const now = new Date();
        ticket.messages.push({
            senderRole: 'support',
            senderName: `${req.authUser.username} (Support)`,
            message: cleanMsg,
            attachments: [],
            createdAt: now,
        });
        ticket.adminResponse = cleanMsg;

        if (markWaiting && ticket.status !== 'Closed' && ticket.status !== 'Resolved') {
            ticket.status = 'Waiting for Customer';
        } else if (ticket.status === 'Open') {
            ticket.status = 'In Progress';
        }

        ticket.timeline.push({
            event: 'Support Response',
            note: `${cleanMsg.slice(0, 90)}${cleanMsg.length > 90 ? '…' : ''}`,
            actor: `${req.authUser.username} (Support)`,
            timestamp: now,
        });
        pushAudit(
            ticket,
            req.authUser,
            'Support Reply Sent',
            cleanMsg.slice(0, 120)
        );
        await ticket.save();
        notifyCustomer(
            ticket.userId,
            `New Support Reply • ${ticket.ticketId}`,
            cleanMsg.slice(0, 120),
            { ticketId: ticket.ticketId, url: '/#support-tickets' }
        );

        return res.json({ success: true, message: 'Response sent to customer.', ticket });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to send response.', error: err.message });
    }
});

// POST /api/admin/support/tickets/:ticketId/internal-notes -> Staff-only note (hidden from customers)
router.post('/tickets/:ticketId/internal-notes', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, false);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const cleanNote = String(req.body?.note || '').trim();
        if (cleanNote.length < 2) {
            return res.status(400).json({ success: false, message: 'Internal note cannot be empty.' });
        }
        if (cleanNote.length > 2000) {
            return res.status(400).json({ success: false, message: 'Note must be 2000 characters or fewer.' });
        }

        ticket.internalNotes.push({
            authorId: mongoose.Types.ObjectId.isValid(req.authUser.id) ? req.authUser.id : null,
            authorName: req.authUser.username,
            authorRole: req.authUser.role,
            note: cleanNote,
            createdAt: new Date(),
        });
        pushAudit(ticket, req.authUser, 'Internal Note Added', cleanNote.slice(0, 120));
        await ticket.save();

        return res.json({ success: true, message: 'Internal note added.', ticket });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to save internal note.', error: err.message });
    }
});

// GET /api/admin/support/refunds -> All refund requests with filters
router.get('/refunds', async (req, res) => {
    try {
        const { search = '', status = 'All' } = req.query || {};
        const query = {};
        if (status && status !== 'All') {
            query.status = String(status).trim();
        }
        const cleanSearch = String(search || '').trim();
        if (cleanSearch) {
            const safeRegex = new RegExp(cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            query.$or = [
                { refundId: safeRegex },
                { orderId: safeRegex },
                { ticketId: safeRegex },
                { userName: safeRegex },
            ];
        }

        const refunds = await RefundRequest.find(query)
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();

        return res.json({ success: true, refunds });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to fetch refund requests.', error: err.message });
    }
});

// PATCH /api/admin/support/refunds/:refundId/status -> Validated refund state machine
router.patch('/refunds/:refundId/status', async (req, res) => {
    try {
        const refund = await findRefundByKey(req.params.refundId, false);
        if (!refund) {
            return res.status(404).json({ success: false, message: 'Refund request not found.' });
        }

        const nextStatus = String(req.body?.status || '').trim();
        const note = String(req.body?.note || '').trim().slice(0, 500);
        const rejectionReason = String(req.body?.rejectionReason || '').trim().slice(0, 500);
        const transactionReference = String(req.body?.transactionReference || '').trim().slice(0, 120);

        if (!RefundRequest.REFUND_STATUSES.includes(nextStatus)) {
            return res.status(400).json({ success: false, message: 'Invalid refund status.' });
        }

        const currentStatus = refund.status;
        if (currentStatus === nextStatus) {
            return res.status(400).json({ success: false, message: `Refund is already "${currentStatus}".` });
        }
        const allowed = ALLOWED_REFUND_TRANSITIONS[currentStatus] || [];
        if (!allowed.includes(nextStatus)) {
            return res.status(400).json({
                success: false,
                message: `Cannot transition refund from "${currentStatus}" to "${nextStatus}".`
            });
        }

        if (nextStatus === 'Rejected' && rejectionReason.length < 5) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a rejection reason (at least 5 characters).'
            });
        }

        const now = new Date();
        refund.status = nextStatus;
        if (nextStatus === 'Rejected') {
            refund.rejectionReason = rejectionReason;
        }
        if (nextStatus === 'Processing' && !refund.processedAt) {
            refund.processedAt = now;
        }
        if (nextStatus === 'Completed') {
            refund.completedAt = now;
            if (!refund.processedAt) refund.processedAt = now;
        }
        if (transactionReference) {
            refund.transactionReference = transactionReference;
        }
        if (note) {
            refund.adminNote = note;
        } else if (nextStatus === 'Rejected') {
            refund.adminNote = rejectionReason;
        }

        refund.history.push({
            status: nextStatus,
            note: nextStatus === 'Rejected'
                ? `Rejected: ${rejectionReason}`
                : (note || `Status updated to ${nextStatus} by ${req.authUser.username}.`),
            actor: `${req.authUser.username} (${req.authUser.role})`,
            timestamp: now,
        });
        pushAudit(
            refund,
            req.authUser,
            'Refund Status Changed',
            `${currentStatus} → ${nextStatus}${transactionReference ? ` | Ref: ${transactionReference}` : ''}${nextStatus === 'Rejected' ? ` | Reason: ${rejectionReason}` : ''}`
        );
        await refund.save();
        notifyCustomer(
            refund.userId,
            `Refund ${refund.refundId} • ${nextStatus}`,
            nextStatus === 'Rejected'
                ? `Your refund request was rejected: ${rejectionReason.slice(0, 100)}`
                : `Your refund request (₹${refund.requestedAmount}) is now ${nextStatus}.`,
            { refundId: refund.refundId, url: '/#refund-support' }
        );

        return res.json({
            success: true,
            message: `Refund ${refund.refundId} updated to ${nextStatus}.`,
            refund,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to update refund status.', error: err.message });
    }
});

// GET /api/admin/support/feedback/analytics -> Real MongoDB customer support feedback analytics
router.get('/feedback/analytics', async (req, res) => {
    try {
        const [feedbackList, allTickets] = await Promise.all([
            SupportFeedback.find({}).sort({ createdAt: -1 }).lean(),
            SupportTicket.find({}, 'issueCategory').lean(),
        ]);

        const totalFeedback = feedbackList.length;
        const avg = (arr) => arr.length > 0
            ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10
            : null;

        const avgOverallRating = avg(feedbackList.map((f) => Number(f.overallRating) || 0));
        const avgResponseQuality = avg(feedbackList.map((f) => Number(f.responseQualityRating) || 0));
        const avgResolutionRating = avg(feedbackList.map((f) => Number(f.resolutionRating) || 0));

        const positiveCount = feedbackList.filter((f) => f.overallRating >= 4).length;
        const neutralCount = feedbackList.filter((f) => f.overallRating === 3).length;
        const negativeCount = feedbackList.filter((f) => f.overallRating <= 2).length;

        const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => ({
            label: `${stars}★`,
            stars,
            count: feedbackList.filter((f) => f.overallRating === stars).length,
        }));

        // Common complaints aggregated from real tickets + negative feedback counts
        const complaintMap = {};
        for (const t of allTickets) {
            const cat = t.issueCategory || 'Other Issues';
            if (!complaintMap[cat]) complaintMap[cat] = { name: cat, totalTickets: 0, negativeFeedback: 0 };
            complaintMap[cat].totalTickets += 1;
        }
        for (const f of feedbackList) {
            const cat = f.issueCategory || 'Other Issues';
            if (!complaintMap[cat]) complaintMap[cat] = { name: cat, totalTickets: 0, negativeFeedback: 0 };
            if (f.overallRating <= 2) complaintMap[cat].negativeFeedback += 1;
        }

        const commonComplaints = Object.values(complaintMap)
            .sort((a, b) => b.totalTickets - a.totalTickets || b.negativeFeedback - a.negativeFeedback)
            .slice(0, 6)
            .map((c) => ({
                ...c,
                shortName: c.name.length > 16 ? `${c.name.slice(0, 14)}…` : c.name,
            }));

        return res.json({
            success: true,
            summary: {
                totalFeedback,
                avgOverallRating,
                avgResponseQuality,
                avgResolutionRating,
                positiveCount,
                neutralCount,
                negativeCount,
            },
            ratingDistribution,
            commonComplaints,
            recentFeedback: feedbackList.slice(0, 30),
        });
    } catch (err) {
        console.error('[Admin Feedback Analytics Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to load feedback analytics.', error: err.message });
    }
});

module.exports = router;

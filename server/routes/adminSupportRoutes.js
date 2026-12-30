const express = require('express');
const mongoose = require('mongoose');
const admin = require('firebase-admin');
const SupportTicket = require('../models/SupportTicket');
const SupportFeedback = require('../models/SupportFeedback');
const SupportChat = require('../models/SupportChat');
const RefundRequest = require('../models/RefundRequest');
const User = require('../models/User');
const Order = require('../models/Order');
const { requireAdminOrSupport } = require('../utils/authToken');
const {
    emitToUser,
    emitToAdmins,
    createAndEmitNotification,
} = require('../services/realtime');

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

// Reuse Render-compatible HTTPS email sending (Resend -> Brevo)
const sendSupportEmail = async ({ to, name = 'Customer', subject, html }) => {
    if (!to) return { sent: false, method: 'none' };
    try {
        if (process.env.RESEND_API_KEY) {
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: process.env.RESEND_FROM || 'FoodExpress <onboarding@resend.dev>',
                    to: [to],
                    subject,
                    html,
                }),
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) {
                const errText = await res.text();
                console.warn(`[Support Email] Resend error (${res.status}): ${errText}`);
                return { sent: false, method: 'resend_error' };
            }
            return { sent: true, method: 'resend' };
        }

        if (process.env.BREVO_API_KEY) {
            const res = await fetch('https://api.brevo.com/v3/smtp/email', {
                method: 'POST',
                headers: {
                    'api-key': process.env.BREVO_API_KEY,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    sender: {
                        name: 'FoodExpress',
                        email: process.env.EMAIL_USER || 'noreply@foodexpress.app',
                    },
                    to: [{ email: to, name }],
                    subject,
                    htmlContent: html,
                }),
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) {
                const errText = await res.text();
                console.warn(`[Support Email] Brevo error (${res.status}): ${errText}`);
                return { sent: false, method: 'brevo_error' };
            }
            return { sent: true, method: 'brevo' };
        }
        return { sent: false, method: 'not_configured' };
    } catch (err) {
        console.warn('[Support Email Warning]', err.message);
        return { sent: false, method: 'error' };
    }
};

const buildCreditEmailHtml = ({ username, isCompensation, amount, ticketId, orderShort, reason, newBalance, refId }) => {
    const heading = isCompensation ? 'Compensation Credited to Your Wallet' : 'Refund Credited to Your Wallet';
    const badge = isCompensation ? 'COMPENSATION' : 'INSTANT REFUND';
    const subline = isCompensation
        ? 'We sincerely apologize for the inconvenience and have added goodwill compensation directly to your FoodExpress Wallet.'
        : 'Since automated bank/UPI gateway refunds are currently unavailable, we have immediately credited your refund directly to your FoodExpress Wallet.';
    return `
        <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; background: #FFF9F2; border: 1px solid #EFE8DF; border-radius: 10px; overflow: hidden;">
            <div style="background: #F47721; color: #FFFFFF; padding: 20px 24px;">
                <div style="font-size: 11px; letter-spacing: 1px; font-weight: bold; opacity: 0.9;">FOODEXPRESS SUPPORT • ${badge}</div>
                <h2 style="margin: 6px 0 0; font-size: 20px;">${heading}</h2>
            </div>
            <div style="background: #FFFFFF; padding: 22px 24px; color: #222222;">
                <p style="margin: 0 0 12px; font-size: 14px;">Hi <strong>${username}</strong>,</p>
                <p style="margin: 0 0 16px; font-size: 13.5px; color: #555555; line-height: 1.5;">${subline}</p>
                <div style="background: #FFF9F2; border: 1px solid #EFE8DF; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
                    <div style="font-size: 24px; font-weight: bold; color: #299B55; margin-bottom: 8px;">+₹${amount}</div>
                    <div style="font-size: 12.5px; color: #444444; line-height: 1.7;">
                        <div><strong>Reference:</strong> ${refId}</div>
                        ${ticketId ? `<div><strong>Ticket ID:</strong> ${ticketId}</div>` : ''}
                        ${orderShort ? `<div><strong>Order ID:</strong> #${orderShort}</div>` : ''}
                        <div><strong>Reason:</strong> ${reason}</div>
                        <div><strong>Updated Wallet Balance:</strong> ₹${newBalance}</div>
                    </div>
                </div>
                <p style="margin: 0; font-size: 12px; color: #777777;">
                    You can view this credit anytime under <strong>FoodExpress → Wallet → Transaction History</strong>.
                </p>
            </div>
        </div>
    `;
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

const computeOrderRefundPolicy = (order) => {
    if (!order) return null;
    const method = String(order.paymentMethod || '').toLowerCase();
    const isCod = method === 'cod';
    const isDelivered = String(order.status || '') === 'Delivered';
    const totalAmount = Number(order.totalAmount || 0);
    const walletUsedAmount = Number(order.walletUsedAmount || 0);
    const cashPayableAmount = isCod
        ? (Number(order.cashPayableAmount) > 0 || walletUsedAmount > 0
            ? Number(order.cashPayableAmount || Math.max(0, totalAmount - walletUsedAmount))
            : totalAmount)
        : 0;
    const isSplitCodWallet = isCod && walletUsedAmount > 0;
    const maxRefundable = isCod && !isDelivered
        ? Math.min(totalAmount, walletUsedAmount) // Only refund wallet part on undelivered COD
        : totalAmount;

    return {
        isCod,
        isDelivered,
        isSplitCodWallet,
        totalAmount,
        walletUsedAmount,
        cashPayableAmount,
        maxRefundable: Math.round(maxRefundable * 100) / 100,
    };
};

// GET /api/admin/support/tickets/:ticketId -> Full ticket + customer + order details + refundPolicy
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

        const lookupUserName = customer?.username || ticket.userName;
        const customerOrders = lookupUserName
            ? await Order.find({ userName: lookupUserName })
                .sort({ createdAt: -1 })
                .limit(10)
                .lean()
            : [];

        return res.json({
            success: true,
            ticket,
            customer,
            order,
            customerOrders,
            refundPolicy: computeOrderRefundPolicy(order),
        });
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
        emitToUser(ticket.userId, 'ticket:updated', { ticketId: ticket.ticketId, status: nextStatus, ticket: ticket.toObject() });
        if (nextStatus === 'Resolved' || nextStatus === 'Closed') {
            emitToUser(ticket.userId, 'ticket:resolved', { ticketId: ticket.ticketId, status: nextStatus });
        }
        emitToAdmins('ticket:updated', { ticketId: ticket.ticketId, status: nextStatus, ticket: ticket.toObject() });
        createAndEmitNotification({
            userId: ticket.userId,
            title: `Ticket ${ticket.ticketId} • ${nextStatus}`,
            message: note || `Your support ticket status was updated to ${nextStatus}.`,
            type: 'ticket',
            relatedTicketId: ticket.ticketId,
            route: 'support-tickets',
        });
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
        emitToUser(ticket.userId, 'ticket:message', { ticketId: ticket.ticketId, ticket: ticket.toObject(), senderRole: 'support' });
        emitToAdmins('ticket:message', { ticketId: ticket.ticketId, ticket: ticket.toObject(), senderRole: 'support' });
        createAndEmitNotification({
            userId: ticket.userId,
            title: `Support Reply • ${ticket.ticketId}`,
            message: cleanMsg.slice(0, 120),
            type: 'ticket',
            relatedTicketId: ticket.ticketId,
            route: 'support-tickets',
        });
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

// POST /api/admin/support/tickets/:ticketId/wallet-action
// Admin immediately credits Refund OR Compensation directly to customer's FoodExpress Wallet
// + logs detailed history + sends Email (Brevo/Resend) AND FCM Push Notification
router.post('/tickets/:ticketId/wallet-action', async (req, res) => {
    try {
        const ticket = await findTicketByKey(req.params.ticketId, false);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Support ticket not found.' });
        }

        const actionType = String(req.body?.actionType || 'refund').toLowerCase() === 'compensation'
            ? 'compensation'
            : 'refund';
        const isCompensation = actionType === 'compensation';
        const amount = Math.round(Number(req.body?.amount) * 100) / 100;
        const reason = String(req.body?.reason || '').trim().slice(0, 500);
        const cancelOrder = Boolean(req.body?.cancelOrder);

        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ success: false, message: 'Please enter a valid amount greater than ₹0.' });
        }
        if (reason.length < 3) {
            return res.status(400).json({ success: false, message: 'Please provide a brief reason for this credit.' });
        }

        const customer = await User.findById(ticket.userId);
        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer account not found.' });
        }

        // Load linked order if present
        let orderDoc = null;
        if (ticket.orderId) {
            orderDoc = mongoose.Types.ObjectId.isValid(ticket.orderId)
                ? await Order.findById(ticket.orderId)
                : await Order.findOne({ orderId: ticket.orderId });
        }

        // COD Safety Guardrail: block refunding unpaid cash on undelivered COD / split COD+Wallet orders
        const policy = computeOrderRefundPolicy(orderDoc);
        if (!isCompensation && policy && policy.isCod && !policy.isDelivered) {
            if (policy.maxRefundable <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Undelivered Cash on Delivery order: no payment was collected yet. Cancel the order instead of refunding (or use Compensation for goodwill credit).'
                });
            }
            if (amount > policy.maxRefundable) {
                return res.status(400).json({
                    success: false,
                    message: `Undelivered COD + Wallet order: only ₹${policy.maxRefundable} was paid via Wallet. The unpaid ₹${policy.cashPayableAmount} cash cannot be refunded.`
                });
            }
        }

        if (!isCompensation && orderDoc && amount > Number(orderDoc.totalAmount || 0)) {
            return res.status(400).json({
                success: false,
                message: `Refund amount (₹${amount}) cannot exceed order total (₹${orderDoc.totalAmount}).`
            });
        }

        const now = new Date();
        const orderShort = orderDoc ? String(orderDoc._id).slice(-6).toUpperCase() : (ticket.orderId ? String(ticket.orderId).slice(-6).toUpperCase() : '');

        // Create/update RefundRequest record when actionType is 'refund'
        let refundDoc = null;
        let refId = '';
        if (!isCompensation) {
            refundDoc = await RefundRequest.findOne({
                userId: customer._id,
                ticketId: ticket.ticketId,
                status: { $in: ['Requested', 'Under Review', 'Approved', 'Processing'] },
            });

            if (refundDoc) {
                refId = `WALLET-${refundDoc.refundId}`;
                refundDoc.requestedAmount = amount;
                refundDoc.status = 'Completed';
                refundDoc.transactionReference = refId;
                refundDoc.adminNote = reason;
                refundDoc.processedAt = refundDoc.processedAt || now;
                refundDoc.completedAt = now;
                refundDoc.history.push({
                    status: 'Completed',
                    note: `₹${amount} immediately credited to FoodExpress Wallet for Ticket ${ticket.ticketId}. Reason: ${reason}`,
                    actor: `${req.authUser.username} (${req.authUser.role})`,
                    timestamp: now,
                });
                pushAudit(refundDoc, req.authUser, 'Ticket Wallet Refund', `₹${amount} credited to ${customer.username} | Ref: ${refId}`);
                await refundDoc.save();
            } else {
                const latest = await RefundRequest.findOne({}, 'refundId').sort({ createdAt: -1 }).lean();
                let nextNum = 10001;
                if (latest?.refundId) {
                    const match = String(latest.refundId).match(/RFD-(\d+)/);
                    if (match) nextNum = Math.max(10001, Number(match[1]) + 1);
                }
                const refundId = `RFD-${nextNum}`;
                refId = `WALLET-${refundId}`;
                refundDoc = await RefundRequest.create({
                    refundId,
                    userId: customer._id,
                    userName: customer.username,
                    orderId: orderDoc ? String(orderDoc._id) : (ticket.orderId || ticket.ticketId),
                    ticketId: ticket.ticketId,
                    originalOrderAmount: orderDoc ? Number(orderDoc.totalAmount || amount) : amount,
                    requestedAmount: amount,
                    reason,
                    paymentMethod: 'FOODEXPRESS WALLET',
                    transactionReference: refId,
                    status: 'Completed',
                    adminNote: reason,
                    processedAt: now,
                    completedAt: now,
                    history: [
                        {
                            status: 'Completed',
                            note: `₹${amount} immediately credited to FoodExpress Wallet by Admin for Ticket ${ticket.ticketId}. Reason: ${reason}`,
                            actor: `${req.authUser.username} (${req.authUser.role})`,
                            timestamp: now,
                        },
                    ],
                    auditLog: [
                        {
                            action: 'Ticket Wallet Refund',
                            actorId: mongoose.Types.ObjectId.isValid(req.authUser.id) ? req.authUser.id : null,
                            actorName: req.authUser.username,
                            actorRole: req.authUser.role,
                            details: `₹${amount} credited to ${customer.username} | Ref: ${refId}`,
                            timestamp: now,
                        },
                    ],
                });
            }
        } else {
            refId = `COMP-${ticket.ticketId}-${String(Date.now()).slice(-4)}`;
        }

        // Cancel linked order if requested and still Pending/Preparing
        if (!isCompensation && cancelOrder && orderDoc && ['Pending', 'Preparing'].includes(orderDoc.status)) {
            orderDoc.status = 'Cancelled';
            await orderDoc.save();
        }

        // IMMEDIATELY credit the customer's real MongoDB wallet + detailed transaction history
        customer.walletBalance = Math.round(((Number(customer.walletBalance) || 0) + amount) * 100) / 100;
        const txDescription = isCompensation
            ? `Compensation (${refId}) • Ticket ${ticket.ticketId}${orderShort ? ` • Order #${orderShort}` : ''} — ${reason}`
            : `Refund (${refId}) • Ticket ${ticket.ticketId}${orderShort ? ` • Order #${orderShort}` : ''} — ${reason}`;

        customer.transactions.push({
            type: 'Credit',
            amount,
            description: txDescription,
            category: 'wallet',
            date: now,
        });
        await customer.save();

        // Update ticket conversation, timeline, and audit log
        const label = isCompensation ? 'Compensation' : 'Refund';
        const customerMsg = isCompensation
            ? `We apologize for the inconvenience. Admin has credited ₹${amount} compensation to your FoodExpress Wallet (${refId}). Reason: ${reason}. Updated Wallet Balance: ₹${customer.walletBalance}.`
            : `Your refund of ₹${amount} has been approved and immediately credited to your FoodExpress Wallet (${refId})${cancelOrder && orderDoc?.status === 'Cancelled' ? ' and your order has been cancelled' : ''}. Reason: ${reason}. Updated Wallet Balance: ₹${customer.walletBalance}.`;

        ticket.messages.push({
            senderRole: 'support',
            senderName: `${req.authUser.username} (Support)`,
            message: customerMsg,
            attachments: [],
            createdAt: now,
        });
        ticket.adminResponse = customerMsg;
        ticket.timeline.push({
            event: `${label} Credited to Wallet (+₹${amount})`,
            note: `${reason} (${refId})`,
            actor: `${req.authUser.username} (${req.authUser.role})`,
            timestamp: now,
        });
        pushAudit(
            ticket,
            req.authUser,
            `${label} Credited to Wallet`,
            `+₹${amount} to ${customer.username} | ${refId} | New Bal: ₹${customer.walletBalance} | Reason: ${reason}`
        );
        await ticket.save();

        // Send BOTH Push Notification, persistent In-App Notification, Realtime Events AND Email
        emitToUser(customer._id, 'wallet:updated', { walletBalance: customer.walletBalance });
        emitToUser(customer._id, 'transaction:new', {
            type: 'Credit',
            amount,
            description: txDescription,
            date: now,
        });
        emitToUser(customer._id, 'ticket:message', { ticketId: ticket.ticketId, ticket: ticket.toObject(), senderRole: 'support' });
        if (!isCompensation && refundDoc) {
            emitToUser(customer._id, 'refund:completed', { refundId: refundDoc.refundId, refund: refundDoc.toObject ? refundDoc.toObject() : refundDoc });
            emitToAdmins('refund:completed', { refundId: refundDoc.refundId, refund: refundDoc.toObject ? refundDoc.toObject() : refundDoc });
        }
        createAndEmitNotification({
            userId: customer._id,
            title: isCompensation ? `₹${amount} Compensation Added!` : `₹${amount} Refunded to Wallet!`,
            message: `${reason} (Wallet Balance: ₹${customer.walletBalance})`,
            type: isCompensation ? 'wallet' : 'refund',
            relatedTicketId: ticket.ticketId,
            route: 'wallet',
        });
        notifyCustomer(
            customer._id,
            isCompensation ? `₹${amount} Compensation Added!` : `₹${amount} Refunded to Wallet!`,
            `${reason} (Ticket ${ticket.ticketId} • Wallet Balance: ₹${customer.walletBalance})`,
            { ticketId: ticket.ticketId, url: '/#wallet' }
        );

        const emailResult = await sendSupportEmail({
            to: customer.email,
            name: customer.username,
            subject: isCompensation
                ? `FoodExpress: ₹${amount} Compensation Credited to Your Wallet`
                : `FoodExpress: ₹${amount} Refund Credited to Your Wallet (${ticket.ticketId})`,
            html: buildCreditEmailHtml({
                username: customer.username,
                isCompensation,
                amount,
                ticketId: ticket.ticketId,
                orderShort,
                reason,
                newBalance: customer.walletBalance,
                refId,
            }),
        });

        return res.json({
            success: true,
            message: `₹${amount} ${label.toLowerCase()} credited to ${customer.username}'s Wallet!${emailResult.sent ? ' Email & notification sent.' : ' Push notification sent.'}`,
            ticket,
            customer: {
                _id: customer._id,
                username: customer.username,
                email: customer.email,
                phone: customer.phone,
                walletBalance: customer.walletBalance,
            },
            order: orderDoc || null,
            refundPolicy: computeOrderRefundPolicy(orderDoc),
            refund: refundDoc,
            emailSent: emailResult.sent,
            emailMethod: emailResult.method,
            newWalletBalance: customer.walletBalance,
        });
    } catch (err) {
        console.error('[Ticket Wallet Action Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to process wallet credit.', error: err.message });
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

const buildDateRangeFilter = (fromStr, toStr) => {
    const f = String(fromStr || '').trim();
    const t = String(toStr || '').trim();
    const range = {};
    if (f) {
        const d = new Date(`${f}T00:00:00.000`);
        if (!Number.isNaN(d.getTime())) range.$gte = d;
    }
    if (t) {
        const d = new Date(`${t}T23:59:59.999`);
        if (!Number.isNaN(d.getTime())) range.$lte = d;
    }
    return Object.keys(range).length > 0 ? range : null;
};

// GET /api/admin/support/compensations -> Real MongoDB history of ALL wallet compensations given
router.get('/compensations', async (req, res) => {
    try {
        const { from = '', to = '', search = '' } = req.query || {};
        const dateRange = buildDateRangeFilter(from, to);
        const cleanSearch = String(search || '').trim().toLowerCase();

        const users = await User.find(
            { 'transactions.type': 'Credit' },
            'username email phone transactions'
        ).lean();

        const compensations = [];
        const uniqueUsers = new Set();

        for (const u of users) {
            const txs = Array.isArray(u.transactions) ? u.transactions : [];
            for (const tx of txs) {
                if (tx.type !== 'Credit') continue;
                const desc = String(tx.description || '');
                if (!/compensation|COMP-/i.test(desc)) continue;

                const txDate = tx.date ? new Date(tx.date) : null;
                if (dateRange && txDate) {
                    if (dateRange.$gte && txDate < dateRange.$gte) continue;
                    if (dateRange.$lte && txDate > dateRange.$lte) continue;
                }

                const refMatch = desc.match(/\((COMP-[^)]+)\)/i);
                const tktMatch = desc.match(/Ticket\s+(TKT-\d+)/i);
                const ordMatch = desc.match(/Order\s+#([A-Za-z0-9]+)/i);
                const reasonPart = desc.includes('—') ? desc.split('—').slice(1).join('—').trim() : desc;

                const entry = {
                    id: String(tx._id || `${u._id}-${txDate?.getTime() || Math.random()}`),
                    refId: refMatch ? refMatch[1] : 'COMP',
                    userId: String(u._id),
                    userName: u.username,
                    userEmail: u.email || '',
                    amount: Number(tx.amount) || 0,
                    ticketId: tktMatch ? tktMatch[1] : '',
                    orderId: ordMatch ? `#${ordMatch[1]}` : '',
                    reason: reasonPart || desc,
                    description: desc,
                    date: tx.date,
                };

                if (cleanSearch) {
                    const hay = `${entry.refId} ${entry.userName} ${entry.userEmail} ${entry.ticketId} ${entry.orderId} ${entry.reason}`.toLowerCase();
                    if (!hay.includes(cleanSearch)) continue;
                }

                compensations.push(entry);
                uniqueUsers.add(String(u._id));
            }
        }

        compensations.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
        const totalAmount = Math.round(compensations.reduce((s, c) => s + (Number(c.amount) || 0), 0) * 100) / 100;

        return res.json({
            success: true,
            summary: {
                totalAmount,
                totalCount: compensations.length,
                uniqueUsers: uniqueUsers.size,
            },
            compensations,
        });
    } catch (err) {
        console.error('[Admin Compensations Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to load compensations.', error: err.message });
    }
});

// GET /api/admin/support/refunds/summary -> Live refund KPIs from MongoDB (supports ?from=&to=)
router.get('/refunds/summary', async (req, res) => {
    try {
        const dateRange = buildDateRangeFilter(req.query?.from, req.query?.to);
        const query = dateRange ? { createdAt: dateRange } : {};
        const refunds = await RefundRequest.find(query, 'status requestedAmount originalOrderAmount').lean();
        const totalRefunds = refunds.length;
        const pendingCount = refunds.filter((r) => ['Requested', 'Under Review'].includes(r.status)).length;
        const approvedCount = refunds.filter((r) => r.status === 'Approved').length;
        const processingCount = refunds.filter((r) => r.status === 'Processing').length;
        const completedCount = refunds.filter((r) => r.status === 'Completed').length;
        const rejectedCount = refunds.filter((r) => r.status === 'Rejected').length;
        const totalRefundedAmount = Math.round(
            refunds.filter((r) => r.status === 'Completed').reduce((s, r) => s + (Number(r.requestedAmount) || 0), 0) * 100
        ) / 100;
        const pendingAmount = Math.round(
            refunds.filter((r) => ACTIVE_REFUND_STATUSES.includes(r.status)).reduce((s, r) => s + (Number(r.requestedAmount) || 0), 0) * 100
        ) / 100;

        return res.json({
            success: true,
            summary: {
                totalRefunds,
                pendingCount,
                approvedCount,
                processingCount,
                completedCount,
                rejectedCount,
                totalRefundedAmount,
                pendingAmount,
            },
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load refund summary.', error: err.message });
    }
});

// POST /api/admin/support/refunds/manual -> Admin issues a direct refund for any customer order
router.post('/refunds/manual', async (req, res) => {
    try {
        const {
            orderId,
            amount,
            reason = 'Direct refund issued by FoodExpress Admin',
            message = '',
            mode = 'wallet', // 'wallet' | 'manual'
            ticketId = null,
        } = req.body || {};

        const rawOrderId = String(orderId || '').trim();
        if (!rawOrderId) {
            return res.status(400).json({ success: false, message: 'Order ID is required.' });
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

        const customer = await User.findOne({ username: orderDoc.userName });
        if (!customer) {
            return res.status(404).json({ success: false, message: `Customer "${orderDoc.userName}" not found.` });
        }

        const originalOrderAmount = Number(orderDoc.totalAmount || 0);
        const refundAmt = Math.round(Number(amount || originalOrderAmount) * 100) / 100;
        if (!Number.isFinite(refundAmt) || refundAmt <= 0) {
            return res.status(400).json({ success: false, message: 'Refund amount must be greater than ₹0.' });
        }
        if (refundAmt > originalOrderAmount) {
            return res.status(400).json({
                success: false,
                message: `Refund amount (₹${refundAmt}) cannot exceed order total (₹${originalOrderAmount}).`
            });
        }

        const cleanReason = String(reason || '').trim().slice(0, 1000) || 'Admin direct refund';
        if (cleanReason.length < 10) {
            return res.status(400).json({ success: false, message: 'Please enter a reason (at least 10 characters).' });
        }
        const cleanMsg = String(message || '').trim().slice(0, 500);

        // Generate unique Refund ID
        const latest = await RefundRequest.findOne({}, 'refundId').sort({ createdAt: -1 }).lean();
        let nextNum = 10001;
        if (latest?.refundId) {
            const match = String(latest.refundId).match(/RFD-(\d+)/);
            if (match) nextNum = Math.max(10001, Number(match[1]) + 1);
        }
        const refundId = `RFD-${nextNum}`;
        const now = new Date();
        const isWallet = mode === 'wallet';

        let txnRef = '';
        if (isWallet) {
            txnRef = `WALLET-${refundId}`;
            customer.walletBalance = Math.round(((Number(customer.walletBalance) || 0) + refundAmt) * 100) / 100;
            customer.transactions.push({
                type: 'Credit',
                amount: refundAmt,
                description: `Refund ${refundId} for Order #${String(orderDoc._id).slice(-6).toUpperCase()}${cleanMsg ? ` — ${cleanMsg}` : ''}`,
                category: 'wallet',
                date: now,
            });
            await customer.save();
        }

        const refund = await RefundRequest.create({
            refundId,
            userId: customer._id,
            userName: customer.username,
            orderId: String(orderDoc._id),
            ticketId: ticketId ? String(ticketId).trim() : null,
            originalOrderAmount,
            requestedAmount: refundAmt,
            reason: cleanReason,
            paymentMethod: isWallet ? 'FOODEXPRESS WALLET' : String(orderDoc.paymentMethod || 'COD').toUpperCase(),
            transactionReference: txnRef,
            status: isWallet ? 'Completed' : 'Approved',
            adminNote: cleanMsg || (isWallet ? `₹${refundAmt} credited directly to FoodExpress Wallet.` : 'Direct manual refund approved by admin.'),
            processedAt: now,
            completedAt: isWallet ? now : null,
            history: [
                {
                    status: isWallet ? 'Completed' : 'Approved',
                    note: isWallet
                        ? `₹${refundAmt} refunded directly to customer's FoodExpress Wallet.${cleanMsg ? ` Message: ${cleanMsg}` : ''}`
                        : `Direct manual refund approved by ${req.authUser.username}.${cleanMsg ? ` Message: ${cleanMsg}` : ''}`,
                    actor: `${req.authUser.username} (${req.authUser.role})`,
                    timestamp: now,
                },
            ],
            auditLog: [
                {
                    action: isWallet ? 'Direct Wallet Refund Issued' : 'Direct Manual Refund Approved',
                    actorId: mongoose.Types.ObjectId.isValid(req.authUser.id) ? req.authUser.id : null,
                    actorName: req.authUser.username,
                    actorRole: req.authUser.role,
                    details: `₹${refundAmt} for order #${String(orderDoc._id).slice(-6).toUpperCase()}${txnRef ? ` | Ref: ${txnRef}` : ''}`,
                    timestamp: now,
                },
            ],
        });

        notifyCustomer(
            customer._id,
            isWallet ? `₹${refundAmt} Refunded to Wallet` : `Refund ${refundId} Approved`,
            cleanMsg || (isWallet
                ? `₹${refundAmt} for Order #${String(orderDoc._id).slice(-6).toUpperCase()} has been credited to your FoodExpress Wallet.`
                : `Your refund ${refundId} of ₹${refundAmt} has been approved.`),
            { refundId: refund.refundId, url: '/#refund-support' }
        );

        return res.status(201).json({
            success: true,
            message: isWallet
                ? `₹${refundAmt} refunded to ${customer.username}'s Wallet (${refundId}).`
                : `Manual refund ${refundId} approved.`,
            refund,
            newWalletBalance: isWallet ? customer.walletBalance : undefined,
        });
    } catch (err) {
        console.error('[Direct Refund Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to issue direct refund.', error: err.message });
    }
});

// POST /api/admin/support/refunds/:refundId/wallet-refund -> Credit customer's real FoodExpress Wallet & mark Completed
router.post('/refunds/:refundId/wallet-refund', async (req, res) => {
    try {
        const refund = await findRefundByKey(req.params.refundId, false);
        if (!refund) {
            return res.status(404).json({ success: false, message: 'Refund request not found.' });
        }
        if (refund.status === 'Completed') {
            return res.status(400).json({ success: false, message: 'This refund has already been completed.' });
        }
        if (refund.status === 'Rejected') {
            return res.status(400).json({ success: false, message: 'Cannot refund a rejected request. Move it to Under Review first.' });
        }

        const customAmount = req.body?.amount !== undefined && req.body?.amount !== ''
            ? Math.round(Number(req.body.amount) * 100) / 100
            : Number(refund.requestedAmount);
        const note = String(req.body?.note || '').trim().slice(0, 500);

        if (!Number.isFinite(customAmount) || customAmount <= 0) {
            return res.status(400).json({ success: false, message: 'Refund amount must be greater than ₹0.' });
        }
        if (customAmount > Number(refund.originalOrderAmount)) {
            return res.status(400).json({
                success: false,
                message: `Refund amount (₹${customAmount}) cannot exceed original order total (₹${refund.originalOrderAmount}).`
            });
        }

        const customer = await User.findById(refund.userId);
        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer account not found.' });
        }

        const now = new Date();
        const txnRef = `WALLET-${refund.refundId}`;
        customer.walletBalance = Math.round(((Number(customer.walletBalance) || 0) + customAmount) * 100) / 100;
        customer.transactions.push({
            type: 'Credit',
            amount: customAmount,
            description: `Refund ${refund.refundId} for Order #${String(refund.orderId).slice(-6).toUpperCase()}${note ? ` — ${note}` : ''}`,
            category: 'wallet',
            date: now,
        });
        await customer.save();

        refund.requestedAmount = customAmount;
        refund.status = 'Completed';
        refund.transactionReference = txnRef;
        refund.processedAt = refund.processedAt || now;
        refund.completedAt = now;
        refund.adminNote = note || `₹${customAmount} refunded directly to FoodExpress Wallet.`;
        refund.history.push({
            status: 'Completed',
            note: `₹${customAmount} credited to customer's FoodExpress Wallet (${txnRef}).${note ? ` Message: ${note}` : ''}`,
            actor: `${req.authUser.username} (${req.authUser.role})`,
            timestamp: now,
        });
        pushAudit(
            refund,
            req.authUser,
            'Refunded to Wallet',
            `₹${customAmount} credited to ${customer.username} | New Balance: ₹${customer.walletBalance} | Ref: ${txnRef}`
        );
        await refund.save();

        notifyCustomer(
            customer._id,
            `₹${customAmount} Refunded to Wallet`,
            note || `Your refund ${refund.refundId} (₹${customAmount}) has been added to your FoodExpress Wallet.`,
            { refundId: refund.refundId, url: '/#wallet' }
        );
        const emailResult = await sendSupportEmail({
            to: customer.email,
            name: customer.username,
            subject: `FoodExpress: ₹${customAmount} Refund Credited to Your Wallet (${refund.refundId})`,
            html: buildCreditEmailHtml({
                username: customer.username,
                isCompensation: false,
                amount: customAmount,
                ticketId: refund.ticketId,
                orderShort: String(refund.orderId || '').slice(-6).toUpperCase(),
                reason: note || refund.reason || 'Admin approved refund',
                newBalance: customer.walletBalance,
                refId: txnRef,
            }),
        });

        return res.json({
            success: true,
            message: `₹${customAmount} refunded to ${customer.username}'s FoodExpress Wallet.${emailResult.sent ? ' Email sent.' : ''}`,
            refund,
            newWalletBalance: customer.walletBalance,
            emailSent: emailResult.sent,
        });
    } catch (err) {
        console.error('[Wallet Refund Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to process wallet refund.', error: err.message });
    }
});

// POST /api/admin/support/refunds/:refundId/message -> Send a message to customer on a refund request
router.post('/refunds/:refundId/message', async (req, res) => {
    try {
        const refund = await findRefundByKey(req.params.refundId, false);
        if (!refund) {
            return res.status(404).json({ success: false, message: 'Refund request not found.' });
        }
        const message = String(req.body?.message || '').trim().slice(0, 600);
        if (message.length < 3) {
            return res.status(400).json({ success: false, message: 'Please type a message (at least 3 characters).' });
        }

        const now = new Date();
        refund.adminNote = message;
        refund.history.push({
            status: refund.status,
            note: `Message from Support: ${message}`,
            actor: `${req.authUser.username} (${req.authUser.role})`,
            timestamp: now,
        });
        pushAudit(refund, req.authUser, 'Refund Message Sent', message.slice(0, 120));
        await refund.save();

        notifyCustomer(
            refund.userId,
            `Update on Refund ${refund.refundId}`,
            message.slice(0, 120),
            { refundId: refund.refundId, url: '/#refund-support' }
        );

        return res.json({
            success: true,
            message: 'Message sent to customer.',
            refund,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to send refund message.', error: err.message });
    }
});

// GET /api/admin/support/chats -> All customer live chat conversations for admin management
router.get('/chats', async (req, res) => {
    try {
        const { status = 'All' } = req.query || {};
        const query = status && status !== 'All' ? { status: String(status).trim() } : {};
        const conversations = await SupportChat.find(query)
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();
        return res.json({ success: true, conversations });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load support chats.', error: err.message });
    }
});

// POST /api/admin/support/chats/:conversationId/reply -> Admin replies to a live chat conversation
router.post('/chats/:conversationId/reply', async (req, res) => {
    try {
        const key = String(req.params.conversationId || '').trim();
        const text = String(req.body?.text || '').trim().slice(0, 2000);
        if (!text) {
            return res.status(400).json({ success: false, message: 'Reply text cannot be empty.' });
        }

        const conv = await SupportChat.findOne({ conversationId: key });
        if (!conv) {
            return res.status(404).json({ success: false, message: 'Conversation not found.' });
        }
        if (conv.status === 'ended') {
            return res.status(400).json({ success: false, message: 'This conversation has already ended.' });
        }

        conv.messages.push({
            senderRole: 'agent',
            senderName: `${req.authUser.username} (Support)`,
            senderId: String(req.authUser.id),
            text,
            attachment: null,
            status: 'delivered',
            createdAt: new Date(),
        });
        await conv.save();

        notifyCustomer(
            conv.userId,
            `New Support Chat Message`,
            text.slice(0, 120),
            { conversationId: conv.conversationId, url: '/#support-chat' }
        );

        return res.json({ success: true, message: 'Chat reply sent.', conversation: conv });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to send chat reply.', error: err.message });
    }
});

// PATCH /api/admin/support/chats/:conversationId/end -> Admin ends a live chat conversation
router.patch('/chats/:conversationId/end', async (req, res) => {
    try {
        const key = String(req.params.conversationId || '').trim();
        const conv = await SupportChat.findOne({ conversationId: key });
        if (!conv) {
            return res.status(404).json({ success: false, message: 'Conversation not found.' });
        }
        conv.status = 'ended';
        conv.endedAt = new Date();
        conv.endedBy = `${req.authUser.username} (${req.authUser.role})`;
        await conv.save();
        return res.json({ success: true, message: 'Conversation ended.', conversation: conv });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to end conversation.', error: err.message });
    }
});

// GET /api/admin/support/refunds -> All refund requests with filters (supports ?from=&to=)
router.get('/refunds', async (req, res) => {
    try {
        const { search = '', status = 'All', from = '', to = '' } = req.query || {};
        const query = {};
        const dateRange = buildDateRangeFilter(from, to);
        if (dateRange) {
            query.createdAt = dateRange;
        }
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
        const refundEventMap = {
            Approved: 'refund:approved',
            Rejected: 'refund:rejected',
            Completed: 'refund:completed',
        };
        const rEv = refundEventMap[nextStatus] || 'refund:updated';
        emitToUser(refund.userId, rEv, { refundId: refund.refundId, status: nextStatus, refund: refund.toObject() });
        emitToAdmins(rEv, { refundId: refund.refundId, status: nextStatus, refund: refund.toObject() });
        createAndEmitNotification({
            userId: refund.userId,
            title: `Refund ${refund.refundId} • ${nextStatus}`,
            message: nextStatus === 'Rejected'
                ? `Rejected: ${rejectionReason.slice(0, 110)}`
                : `Your refund request (₹${refund.requestedAmount}) is now ${nextStatus}.`,
            type: 'refund',
            relatedRefundId: refund.refundId,
            relatedOrderId: refund.orderId,
            route: 'refund-support',
        });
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

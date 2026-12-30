const mongoose = require('mongoose');
const { verifyAuthToken } = require('../utils/authToken');
const User = require('../models/User');
const Order = require('../models/Order');
const Notification = require('../models/Notification');

let realtimeNs = null;

const ALLOWED_STAFF_ROLES = new Set(['admin', 'support']);

function initRealtime(io) {
    if (!io) return null;
    realtimeNs = io.of('/realtime');

    // Authenticate every socket connection via signed token + live DB user check
    realtimeNs.use(async (socket, next) => {
        try {
            const rawToken = socket.handshake.auth?.token
                || (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
            const payload = verifyAuthToken(rawToken);
            if (!payload?.uid) {
                return next(new Error('Unauthorized: valid authentication token required.'));
            }

            const dbUser = await User.findById(payload.uid)
                .select('username role isBlocked')
                .lean();

            if (!dbUser || dbUser.isBlocked) {
                return next(new Error('Forbidden: account inactive or unavailable.'));
            }

            socket.authUser = {
                id: String(dbUser._id),
                username: String(dbUser.username || payload.username || ''),
                role: String(dbUser.role || 'user').toLowerCase(),
            };
            return next();
        } catch (err) {
            return next(new Error('Authentication error.'));
        }
    });

    realtimeNs.on('connection', (socket) => {
        const { id, role } = socket.authUser;

        // Every authenticated user joins ONLY their own private room
        socket.join(`user:${id}`);

        // Only verified admin/support staff join the admin room
        if (ALLOWED_STAFF_ROLES.has(role)) {
            socket.join('admin:room');
        }

        // Authorized order-room subscription (server validates ownership or staff role)
        socket.on('order:subscribe', async (orderId, ack) => {
            try {
                const key = String(orderId || '').trim();
                if (!key || !mongoose.Types.ObjectId.isValid(key)) {
                    return ack && ack({ ok: false, message: 'Invalid order ID.' });
                }
                const order = await Order.findById(key).select('userName').lean();
                if (!order) {
                    return ack && ack({ ok: false, message: 'Order not found.' });
                }
                const isOwner = String(order.userName || '').toLowerCase() === String(socket.authUser.username || '').toLowerCase();
                if (!isOwner && !ALLOWED_STAFF_ROLES.has(role)) {
                    return ack && ack({ ok: false, message: 'Access denied to this order room.' });
                }
                socket.join(`order:${key}`);
                return ack && ack({ ok: true });
            } catch {
                return ack && ack({ ok: false, message: 'Subscription failed.' });
            }
        });

        socket.on('order:unsubscribe', (orderId) => {
            const key = String(orderId || '').trim();
            if (key) socket.leave(`order:${key}`);
        });

        // Re-sync request helper on reconnect
        socket.on('sync:ping', (ack) => {
            if (typeof ack === 'function') {
                ack({ ok: true, serverTime: new Date().toISOString() });
            }
        });
    });

    return realtimeNs;
}

function getRealtimeNamespace() {
    return realtimeNs;
}

function emitToUser(userId, event, payload) {
    if (!realtimeNs || !userId) return;
    realtimeNs.to(`user:${String(userId)}`).emit(event, payload);
}

function emitToAdmins(event, payload) {
    if (!realtimeNs) return;
    realtimeNs.to('admin:room').emit(event, payload);
}

function emitToOrder(orderId, event, payload) {
    if (!realtimeNs || !orderId) return;
    realtimeNs.to(`order:${String(orderId)}`).emit(event, payload);
}

function emitPublic(event, payload) {
    if (!realtimeNs) return;
    realtimeNs.emit(event, payload);
}

async function createAndEmitNotification({
    userId,
    title,
    message,
    type = 'system',
    relatedOrderId = null,
    relatedTicketId = null,
    relatedRefundId = null,
    route = 'home',
}) {
    if (!userId || !title || !message) return null;
    try {
        const doc = await Notification.create({
            userId,
            title: String(title).slice(0, 160),
            message: String(message).slice(0, 600),
            type,
            relatedOrderId: relatedOrderId ? String(relatedOrderId) : null,
            relatedTicketId: relatedTicketId ? String(relatedTicketId) : null,
            relatedRefundId: relatedRefundId ? String(relatedRefundId) : null,
            route: String(route || 'home'),
            isRead: false,
        });

        const unreadCount = await Notification.countDocuments({ userId, isRead: false });
        const payload = doc.toObject();
        emitToUser(userId, 'notification:new', payload);
        emitToUser(userId, 'notification:countUpdated', { unreadCount });
        return payload;
    } catch (err) {
        console.warn('[Realtime Notification Warning]', err.message);
        return null;
    }
}

async function notifyAdmins({
    title,
    message,
    type = 'system',
    relatedOrderId = null,
    relatedTicketId = null,
    relatedRefundId = null,
    route = 'admin-orders',
}) {
    try {
        const admins = await User.find({ role: { $in: ['admin', 'support'] }, isBlocked: { $ne: true } })
            .select('_id')
            .lean();
        if (!admins.length) return [];

        const results = await Promise.all(
            admins.map((a) => createAndEmitNotification({
                userId: a._id,
                title,
                message,
                type,
                relatedOrderId,
                relatedTicketId,
                relatedRefundId,
                route,
            }))
        );
        return results.filter(Boolean);
    } catch (err) {
        console.warn('[Notify Admins Warning]', err.message);
        return [];
    }
}

module.exports = {
    initRealtime,
    getRealtimeNamespace,
    emitToUser,
    emitToAdmins,
    emitToOrder,
    emitPublic,
    createAndEmitNotification,
    notifyAdmins,
};

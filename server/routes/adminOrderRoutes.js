const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const { requireAdminOrSupport } = require('../utils/authToken');
const {
    emitToUser,
    emitToAdmins,
    emitToOrder,
    createAndEmitNotification,
} = require('../services/realtime');

const router = express.Router();
router.use(requireAdminOrSupport);

const ALLOWED_STATUSES = ['Pending', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'];

const ALLOWED_BULK_TRANSITIONS = {
    'Pending': ['Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'],
    'Preparing': ['Ready', 'Out for Delivery', 'Delivered', 'Cancelled'],
    'Ready': ['Out for Delivery', 'Delivered', 'Cancelled'],
    'Out for Delivery': ['Delivered', 'Cancelled'],
    'Delivered': [],
    'Cancelled': [],
};

const computePriority = (order) => {
    if (order.priorityOverride && order.priorityOverride !== 'Auto') {
        return order.priorityOverride;
    }
    if (['Delivered'].includes(order.status)) return null;
    if (order.status === 'Cancelled') return 'High';
    const ageMins = (Date.now() - new Date(order.createdAt).getTime()) / 60000;
    if (ageMins >= 30 || Number(order.totalAmount || 0) >= 500) return 'High';
    if (ageMins >= 15 || order.status === 'Preparing') return 'Medium';
    return 'Low';
};

const buildDateRange = (fromStr, toStr, preset) => {
    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    if (preset === 'today') {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { $gte: today, $lte: end };
    }
    if (preset === 'yesterday') {
        const start = new Date(today);
        start.setDate(start.getDate() - 1);
        const end = new Date(start);
        end.setHours(23, 59, 59, 999);
        return { $gte: start, $lte: end };
    }
    if (preset === '7d') {
        const start = new Date(today);
        start.setDate(start.getDate() - 6);
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { $gte: start, $lte: end };
    }
    if (preset === '30d') {
        const start = new Date(today);
        start.setDate(start.getDate() - 29);
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { $gte: start, $lte: end };
    }

    const range = {};
    if (fromStr) {
        const d = new Date(`${String(fromStr).trim()}T00:00:00.000`);
        if (!Number.isNaN(d.getTime())) range.$gte = d;
    }
    if (toStr) {
        const d = new Date(`${String(toStr).trim()}T23:59:59.999`);
        if (!Number.isNaN(d.getTime())) range.$lte = d;
    }
    return Object.keys(range).length > 0 ? range : null;
};

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildOrderFilter = (queryParams = {}) => {
    const {
        search = '',
        status = 'All',
        assignment = 'All',
        paymentMethod = 'All',
        from = '',
        to = '',
        datePreset = '',
        workerId = '',
        minAmount = '',
        maxAmount = '',
    } = queryParams;

    const filter = {};
    if (status && status !== 'All') {
        filter.status = String(status).trim();
    }
    if (paymentMethod && paymentMethod !== 'All') {
        filter.paymentMethod = new RegExp(`^${escapeRegex(paymentMethod)}$`, 'i');
    }
    if (assignment === 'Assigned') {
        filter.assignedWorkerName = { $exists: true, $nin: ['', null] };
    } else if (assignment === 'Unassigned') {
        filter.$or = [{ assignedWorkerName: { $exists: false } }, { assignedWorkerName: '' }, { assignedWorkerName: null }];
    }
    if (workerId && mongoose.Types.ObjectId.isValid(workerId)) {
        filter.assignedWorkerId = new mongoose.Types.ObjectId(workerId);
    }

    const dateRange = buildDateRange(from, to, datePreset);
    if (dateRange) {
        filter.createdAt = dateRange;
    }

    if (minAmount !== '' || maxAmount !== '') {
        filter.totalAmount = {};
        if (minAmount !== '' && Number.isFinite(Number(minAmount))) filter.totalAmount.$gte = Number(minAmount);
        if (maxAmount !== '' && Number.isFinite(Number(maxAmount))) filter.totalAmount.$lte = Number(maxAmount);
        if (Object.keys(filter.totalAmount).length === 0) delete filter.totalAmount;
    }

    const cleanSearch = String(search || '').trim();
    if (cleanSearch) {
        const rx = new RegExp(escapeRegex(cleanSearch), 'i');
        const searchOr = [
            { orderId: rx },
            { userName: rx },
            { assignedWorkerName: rx },
            { 'addressSnapshot.mobileNumber': rx },
            { 'items.name': rx },
        ];
        if (filter.$or) {
            filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
            delete filter.$or;
        } else {
            filter.$or = searchOr;
        }
    }

    return filter;
};

// GET /api/admin/orders/stats -> MongoDB aggregation KPIs + real 7-day sparklines
router.get('/stats', async (req, res) => {
    try {
        const dateRange = buildDateRange(req.query?.from, req.query?.to, req.query?.datePreset);
        const match = dateRange ? { createdAt: dateRange } : {};

        const [statusAgg, revenueAgg] = await Promise.all([
            Order.aggregate([
                { $match: match },
                { $group: { _id: '$status', count: { $sum: 1 } } },
            ]),
            Order.aggregate([
                { $match: { ...match, status: { $ne: 'Cancelled' } } },
                { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } },
            ]),
        ]);

        const counts = {
            total: 0,
            Pending: 0,
            Preparing: 0,
            Ready: 0,
            'Out for Delivery': 0,
            Delivered: 0,
            Cancelled: 0,
        };
        for (const row of statusAgg) {
            counts.total += row.count;
            if (counts[row._id] !== undefined) counts[row._id] = row.count;
        }

        // Real 7-day sparklines
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const sevenDaysAgo = new Date(today);
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

        const trendAgg = await Order.aggregate([
            { $match: { createdAt: { $gte: sevenDaysAgo } } },
            {
                $group: {
                    _id: {
                        day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                        status: '$status',
                    },
                    count: { $sum: 1 },
                },
            },
        ]);

        const sparklines = {
            total: [], Pending: [], Preparing: [], Ready: [], 'Out for Delivery': [], Delivered: [], Cancelled: [],
        };
        for (let i = 6; i >= 0; i--) {
            const d = new Date(today);
            d.setDate(d.getDate() - i);
            const key = d.toISOString().split('T')[0];
            const dayRows = trendAgg.filter((r) => r._id.day === key);
            const totalDay = dayRows.reduce((s, r) => s + r.count, 0);
            sparklines.total.push(totalDay);
            for (const st of ALLOWED_STATUSES) {
                const matchRow = dayRows.find((r) => r._id.status === st);
                sparklines[st].push(matchRow ? matchRow.count : 0);
            }
        }

        return res.json({
            success: true,
            counts,
            totalRevenue: Math.round(revenueAgg[0]?.totalRevenue || 0),
            sparklines,
        });
    } catch (err) {
        console.error('[Admin Orders Stats Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to load order stats.', error: err.message });
    }
});

// GET /api/admin/orders/workers/available -> Real staff/delivery workers + active MongoDB workload
router.get('/workers/available', async (req, res) => {
    try {
        const [workers, workloadAgg] = await Promise.all([
            User.find(
                { role: { $in: ['delivery', 'worker', 'support', 'admin'] }, isBlocked: { $ne: true } },
                'username email phone role'
            ).lean(),
            Order.aggregate([
                { $match: { status: { $in: ['Pending', 'Preparing', 'Out for Delivery'] }, assignedWorkerId: { $ne: null } } },
                { $group: { _id: '$assignedWorkerId', activeOrders: { $sum: 1 } } },
            ]),
        ]);

        const loadMap = new Map(workloadAgg.map((w) => [String(w._id), w.activeOrders]));
        const list = workers.map((w) => ({
            id: String(w._id),
            name: w.username,
            phone: w.phone || '',
            email: w.email || '',
            role: w.role || 'worker',
            activeOrders: loadMap.get(String(w._id)) || 0,
        })).sort((a, b) => a.activeOrders - b.activeOrders);

        return res.json({ success: true, workers: list });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load workers.', error: err.message });
    }
});

// GET /api/admin/orders/export -> CSV export of filtered or selected orders
router.get('/export', async (req, res) => {
    try {
        const idsParam = String(req.query?.ids || '').trim();
        let filter = buildOrderFilter(req.query);
        if (idsParam) {
            const ids = idsParam.split(',').filter((id) => mongoose.Types.ObjectId.isValid(id));
            if (ids.length > 0) filter = { _id: { $in: ids } };
        }

        const orders = await Order.find(filter)
            .sort({ createdAt: -1 })
            .limit(5000)
            .lean();

        const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const header = ['Order ID', 'Customer', 'Phone', 'Items', 'Amount (INR)', 'Payment Method', 'Wallet Used', 'COD Payable', 'Status', 'Assigned To', 'Date'];
        const rows = orders.map((o) => {
            const shortId = o.orderId || `#${String(o._id).slice(-6).toUpperCase()}`;
            const itemsStr = (o.items || []).map((it) => `${it.quantity || 1}x ${it.name}`).join('; ');
            return [
                shortId,
                o.userName || '',
                o.addressSnapshot?.mobileNumber || '',
                itemsStr,
                o.totalAmount ?? 0,
                String(o.paymentMethod || '').toUpperCase(),
                o.walletUsedAmount ?? 0,
                o.cashPayableAmount ?? 0,
                o.status || 'Pending',
                o.assignedWorkerName || 'Unassigned',
                o.createdAt ? new Date(o.createdAt).toISOString() : '',
            ].map(csvEscape).join(',');
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="foodexpress-orders-${Date.now()}.csv"`);
        return res.send([header.join(','), ...rows].join('\n'));
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to export orders.', error: err.message });
    }
});

// GET /api/admin/orders -> Server-side paginated, searchable, filterable orders list
router.get('/', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
        const limit = [20, 25, 50, 100].includes(parseInt(req.query?.limit, 10))
            ? parseInt(req.query.limit, 10)
            : 20;
        const priorityFilter = String(req.query?.priority || 'All');

        const filter = buildOrderFilter(req.query);
        const skip = (page - 1) * limit;

        const [rawOrders, total] = await Promise.all([
            Order.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Order.countDocuments(filter),
        ]);

        // Enrich customer phone numbers from User collection in a single batched query
        const userNames = Array.from(new Set(rawOrders.map((o) => o.userName).filter(Boolean)));
        const userDocs = userNames.length > 0
            ? await User.find({ username: { $in: userNames } }, 'username phone email').lean()
            : [];
        const userMap = new Map(userDocs.map((u) => [u.username, u]));

        let orders = rawOrders.map((o) => {
            const u = userMap.get(o.userName);
            const ageMins = (Date.now() - new Date(o.createdAt).getTime()) / 60000;
            return {
                ...o,
                displayId: o.orderId || `#${String(o._id).slice(-6).toUpperCase()}`,
                customerPhone: o.addressSnapshot?.mobileNumber || u?.phone || '',
                customerEmail: u?.email || '',
                priority: computePriority(o),
                isNew: ageMins < 15 && o.status === 'Pending',
            };
        });

        if (priorityFilter && priorityFilter !== 'All') {
            orders = orders.filter((o) => o.priority === priorityFilter);
        }

        return res.json({
            success: true,
            orders,
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        });
    } catch (err) {
        console.error('[Admin Orders List Error]', err);
        return res.status(500).json({ success: false, message: 'Failed to load orders.', error: err.message });
    }
});

// GET /api/admin/orders/:orderId -> Single order detail + real timeline
router.get('/:orderId', async (req, res) => {
    try {
        const key = String(req.params.orderId || '').trim();
        let order = mongoose.Types.ObjectId.isValid(key)
            ? await Order.findById(key).lean()
            : await Order.findOne({ orderId: key }).lean();
        if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

        const customer = order.userName
            ? await User.findOne({ username: order.userName }, 'username email phone walletBalance').lean()
            : null;

        const timeline = Array.isArray(order.timeline) && order.timeline.length > 0
            ? order.timeline
            : [
                {
                    event: 'Order Placed',
                    note: `Placed by ${order.userName} (${String(order.paymentMethod || '').toUpperCase()})`,
                    actor: order.userName,
                    timestamp: order.createdAt,
                },
                ...(order.assignedWorkerName ? [{
                    event: 'Worker Assigned',
                    note: `Assigned to ${order.assignedWorkerName}`,
                    actor: 'Admin',
                    timestamp: order.createdAt,
                }] : []),
                ...(order.status !== 'Pending' ? [{
                    event: `Status: ${order.status}`,
                    note: `Order is currently ${order.status}`,
                    actor: 'FoodExpress',
                    timestamp: order.createdAt,
                }] : []),
            ];

        return res.json({
            success: true,
            order: {
                ...order,
                displayId: order.orderId || `#${String(order._id).slice(-6).toUpperCase()}`,
                priority: computePriority(order),
                timeline,
            },
            customer,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load order details.', error: err.message });
    }
});

// PATCH /api/admin/orders/:orderId/status -> Validated single status update
router.patch('/:orderId/status', async (req, res) => {
    try {
        const key = String(req.params.orderId || '').trim();
        const nextStatus = String(req.body?.status || '').trim();
        if (!ALLOWED_STATUSES.includes(nextStatus)) {
            return res.status(400).json({ success: false, message: 'Invalid order status.' });
        }

        const order = mongoose.Types.ObjectId.isValid(key)
            ? await Order.findById(key)
            : await Order.findOne({ orderId: key });
        if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

        const prevStatus = order.status;
        order.status = nextStatus;
        if (!Array.isArray(order.timeline)) order.timeline = [];
        order.timeline.push({
            event: `Status: ${nextStatus}`,
            note: `Updated from ${prevStatus} to ${nextStatus}`,
            actor: `${req.authUser.username} (${req.authUser.role})`,
            timestamp: new Date(),
        });
        await order.save();

        const payload = {
            orderId: String(order._id),
            status: nextStatus,
            prevStatus,
            order: order.toObject(),
        };
        // Emit immediately for sub-second real-time updates to customer & admin
        emitToAdmins('order:statusChanged', payload);
        emitToOrder(String(order._id), 'order:statusChanged', payload);

        // Return fast HTTP response immediately; notify customer via Socket.IO + DB + FCM asynchronously
        res.json({ success: true, message: `Order updated to ${nextStatus}.`, order });

        setImmediate(async () => {
            try {
                const customer = await User.findOne({ username: order.userName }).select('_id fcmTokens fcmToken').lean();
                if (!customer) return;
                emitToUser(customer._id, 'order:statusChanged', payload);
                await createAndEmitNotification({
                    userId: customer._id,
                    title: `Order ${nextStatus}`,
                    message: `Your order #${String(order._id).slice(-6).toUpperCase()} is now ${nextStatus}.`,
                    type: 'order',
                    relatedOrderId: String(order._id),
                    route: 'my-orders',
                });
                const adminSdk = require('firebase-admin');
                if (adminSdk.apps && adminSdk.apps.length > 0) {
                    const tokens = Array.from(new Set([
                        ...(Array.isArray(customer.fcmTokens) ? customer.fcmTokens : []),
                        ...(customer.fcmToken ? [customer.fcmToken] : []),
                    ].filter(Boolean)));
                    if (tokens.length > 0) {
                        await adminSdk.messaging().sendEachForMulticast({
                            tokens,
                            notification: {
                                title: `Order ${nextStatus}`,
                                body: `Your order #${String(order._id).slice(-6).toUpperCase()} is now ${nextStatus}.`,
                            },
                            data: { orderId: String(order._id), status: nextStatus, url: '/#my-orders' },
                        });
                    }
                }
            } catch (notifyErr) {
                console.warn('[Async Status Notify Warning]', notifyErr.message);
            }
        });
        return;
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to update status.', error: err.message });
    }
});

// POST /api/admin/orders/:orderId/assign -> Assign / reassign / unassign delivery worker
router.post('/:orderId/assign', async (req, res) => {
    try {
        const key = String(req.params.orderId || '').trim();
        const workerId = String(req.body?.workerId || '').trim();

        const order = mongoose.Types.ObjectId.isValid(key)
            ? await Order.findById(key)
            : await Order.findOne({ orderId: key });
        if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
        if (['Cancelled', 'Delivered'].includes(order.status)) {
            return res.status(400).json({ success: false, message: `Cannot assign a worker to a ${order.status} order.` });
        }

        if (!workerId) {
            order.assignedWorkerId = null;
            order.assignedWorkerName = '';
            order.assignedWorkerPhone = '';
            order.timeline = [...(order.timeline || []), {
                event: 'Worker Unassigned',
                note: 'Removed assigned delivery partner',
                actor: req.authUser.username,
                timestamp: new Date(),
            }];
            await order.save();
            emitToAdmins('order:updated', { orderId: String(order._id), order: order.toObject() });
            return res.json({ success: true, message: 'Order unassigned.', order });
        }

        if (!mongoose.Types.ObjectId.isValid(workerId)) {
            return res.status(400).json({ success: false, message: 'Invalid worker ID.' });
        }
        const worker = await User.findById(workerId, 'username phone role isBlocked').lean();
        if (!worker || worker.isBlocked) {
            return res.status(404).json({ success: false, message: 'Worker account not found or inactive.' });
        }

        order.assignedWorkerId = worker._id;
        order.assignedWorkerName = worker.username;
        order.assignedWorkerPhone = worker.phone || '';
        order.timeline = [...(order.timeline || []), {
            event: 'Worker Assigned',
            note: `Assigned to ${worker.username}${worker.phone ? ` (${worker.phone})` : ''}`,
            actor: req.authUser.username,
            timestamp: new Date(),
        }];
        await order.save();

        const payload = { orderId: String(order._id), order: order.toObject(), workerName: worker.username };
        emitToAdmins('order:updated', payload);
        emitToUser(worker._id, 'delivery:assigned', payload);
        createAndEmitNotification({
            userId: worker._id,
            title: `New Delivery Assigned`,
            message: `Order #${String(order._id).slice(-6).toUpperCase()} (${order.userName}) assigned to you.`,
            type: 'delivery',
            relatedOrderId: String(order._id),
            route: 'delivery-partner',
        });

        return res.json({ success: true, message: `Assigned to ${worker.username}.`, order });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to assign worker.', error: err.message });
    }
});

// POST /api/admin/orders/bulk-assign -> Bulk assign eligible orders to a worker
router.post('/bulk-assign', async (req, res) => {
    try {
        const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
        const workerId = String(req.body?.workerId || '').trim();
        if (orderIds.length === 0 || !mongoose.Types.ObjectId.isValid(workerId)) {
            return res.status(400).json({ success: false, message: 'Select orders and a valid worker.' });
        }
        const worker = await User.findById(workerId, 'username phone isBlocked').lean();
        if (!worker || worker.isBlocked) {
            return res.status(404).json({ success: false, message: 'Worker not found or inactive.' });
        }

        const succeeded = [];
        const failed = [];
        for (const id of orderIds) {
            if (!mongoose.Types.ObjectId.isValid(id)) {
                failed.push({ id, reason: 'Invalid ID' });
                continue;
            }
            const ord = await Order.findById(id);
            if (!ord) { failed.push({ id, reason: 'Not found' }); continue; }
            if (['Cancelled', 'Delivered'].includes(ord.status)) {
                failed.push({ id, reason: `Order is ${ord.status}` });
                continue;
            }
            ord.assignedWorkerId = worker._id;
            ord.assignedWorkerName = worker.username;
            ord.assignedWorkerPhone = worker.phone || '';
            ord.timeline = [...(ord.timeline || []), {
                event: 'Worker Assigned (Bulk)',
                note: `Assigned to ${worker.username}`,
                actor: req.authUser.username,
                timestamp: new Date(),
            }];
            await ord.save();
            succeeded.push(String(ord._id));
        }

        emitToAdmins('order:updated', { bulk: true, count: succeeded.length });
        return res.json({
            success: true,
            message: `Assigned ${succeeded.length} order(s) to ${worker.username}.${failed.length ? ` ${failed.length} skipped.` : ''}`,
            succeeded,
            failed,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Bulk assignment failed.', error: err.message });
    }
});

// POST /api/admin/orders/bulk-status -> Bulk update statuses with transition validation
router.post('/bulk-status', async (req, res) => {
    try {
        const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
        const nextStatus = String(req.body?.status || '').trim();
        if (orderIds.length === 0 || !ALLOWED_STATUSES.includes(nextStatus)) {
            return res.status(400).json({ success: false, message: 'Select orders and a valid status.' });
        }

        const succeeded = [];
        const failed = [];
        for (const id of orderIds) {
            if (!mongoose.Types.ObjectId.isValid(id)) {
                failed.push({ id, reason: 'Invalid ID' });
                continue;
            }
            const ord = await Order.findById(id);
            if (!ord) { failed.push({ id, reason: 'Not found' }); continue; }
            const allowed = ALLOWED_BULK_TRANSITIONS[ord.status] || [];
            if (!allowed.includes(nextStatus)) {
                failed.push({ id, reason: `Cannot move ${ord.status} → ${nextStatus}` });
                continue;
            }
            const prev = ord.status;
            ord.status = nextStatus;
            ord.timeline = [...(ord.timeline || []), {
                event: `Status: ${nextStatus} (Bulk)`,
                note: `Updated from ${prev} to ${nextStatus}`,
                actor: req.authUser.username,
                timestamp: new Date(),
            }];
            await ord.save();
            succeeded.push(String(ord._id));

            const cust = await User.findOne({ username: ord.userName }).select('_id').lean();
            if (cust) {
                emitToUser(cust._id, 'order:statusChanged', { orderId: String(ord._id), status: nextStatus });
            }
        }

        emitToAdmins('order:statusChanged', { bulk: true, status: nextStatus, count: succeeded.length });
        return res.json({
            success: true,
            message: `Updated ${succeeded.length} order(s) to ${nextStatus}.${failed.length ? ` ${failed.length} skipped.` : ''}`,
            succeeded,
            failed,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Bulk status update failed.', error: err.message });
    }
});

// POST /api/admin/orders/bulk-notify -> Notify selected customers via persistent notification
router.post('/bulk-notify', async (req, res) => {
    try {
        const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
        const message = String(req.body?.message || '').trim().slice(0, 400);
        if (orderIds.length === 0 || message.length < 3) {
            return res.status(400).json({ success: false, message: 'Select orders and enter a message.' });
        }

        const orders = await Order.find({ _id: { $in: orderIds.filter((id) => mongoose.Types.ObjectId.isValid(id)) } }, 'userName').lean();
        const userNames = Array.from(new Set(orders.map((o) => o.userName).filter(Boolean)));
        const users = await User.find({ username: { $in: userNames } }, '_id').lean();

        await Promise.all(users.map((u) => createAndEmitNotification({
            userId: u._id,
            title: 'Update on Your FoodExpress Order',
            message,
            type: 'order',
            route: 'my-orders',
        })));

        return res.json({ success: true, message: `Notified ${users.length} customer(s).`, count: users.length });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to notify customers.', error: err.message });
    }
});

module.exports = router;

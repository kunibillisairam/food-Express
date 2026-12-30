const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { requireAuth } = require('../utils/authToken');
const { emitToUser } = require('../services/realtime');

const router = express.Router();
router.use(requireAuth);

// GET /api/notifications -> Logged-in user's persistent notifications + unread count
router.get('/', async (req, res) => {
    try {
        const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 40));
        const [notifications, unreadCount] = await Promise.all([
            Notification.find({ userId: req.authUser.id })
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean(),
            Notification.countDocuments({ userId: req.authUser.id, isRead: false }),
        ]);
        return res.json({ success: true, notifications, unreadCount });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load notifications.', error: err.message });
    }
});

// PATCH /api/notifications/:id/read -> Mark a single notification as read (owner-only)
router.patch('/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
        }
        const doc = await Notification.findOneAndUpdate(
            { _id: id, userId: req.authUser.id },
            { $set: { isRead: true } },
            { new: true }
        ).lean();

        if (!doc) {
            return res.status(404).json({ success: false, message: 'Notification not found.' });
        }

        const unreadCount = await Notification.countDocuments({ userId: req.authUser.id, isRead: false });
        emitToUser(req.authUser.id, 'notification:read', { id: String(doc._id) });
        emitToUser(req.authUser.id, 'notification:countUpdated', { unreadCount });
        return res.json({ success: true, notification: doc, unreadCount });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to mark notification read.', error: err.message });
    }
});

// PATCH /api/notifications/read-all -> Mark all notifications as read for current user
router.patch('/read-all', async (req, res) => {
    try {
        await Notification.updateMany(
            { userId: req.authUser.id, isRead: false },
            { $set: { isRead: true } }
        );
        emitToUser(req.authUser.id, 'notification:countUpdated', { unreadCount: 0 });
        return res.json({ success: true, unreadCount: 0 });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to mark all notifications read.', error: err.message });
    }
});

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const Address = require('../models/Address');
const User = require('../models/User');
const { requireAuth } = require('../utils/authToken');

const router = express.Router();

const ALLOWED_TYPES = new Set(['Home', 'Work', 'Other']);

function validateAddressPayload(body, isPartial = false) {
    const errors = {};
    const clean = {};

    const trim = (val) => (typeof val === 'string' ? val.trim() : '');

    if (!isPartial || body.fullName !== undefined) {
        const v = trim(body.fullName);
        if (!v || v.length < 2) errors.fullName = 'Full name must be at least 2 characters.';
        else clean.fullName = v.slice(0, 100);
    }

    if (!isPartial || body.mobileNumber !== undefined) {
        const digits = trim(String(body.mobileNumber || '')).replace(/\D/g, '');
        if (!/^[6-9]\d{9}$/.test(digits)) {
            errors.mobileNumber = 'Enter a valid 10-digit mobile number.';
        } else {
            clean.mobileNumber = digits;
        }
    }

    if (!isPartial || body.houseFlatBuilding !== undefined) {
        const v = trim(body.houseFlatBuilding);
        if (!v) errors.houseFlatBuilding = 'House / Flat / Building details are required.';
        else clean.houseFlatBuilding = v.slice(0, 200);
    }

    if (!isPartial || body.areaStreetLocality !== undefined) {
        const v = trim(body.areaStreetLocality);
        if (!v) errors.areaStreetLocality = 'Area / Street / Locality is required.';
        else clean.areaStreetLocality = v.slice(0, 250);
    }

    if (body.landmark !== undefined) {
        clean.landmark = trim(body.landmark).slice(0, 150);
    }

    if (!isPartial || body.city !== undefined) {
        const v = trim(body.city);
        if (!v) errors.city = 'City is required.';
        else clean.city = v.slice(0, 100);
    }

    if (!isPartial || body.state !== undefined) {
        const v = trim(body.state);
        if (!v) errors.state = 'State is required.';
        else clean.state = v.slice(0, 100);
    }

    if (!isPartial || body.pincode !== undefined) {
        const digits = trim(String(body.pincode || '')).replace(/\D/g, '');
        if (!/^\d{6}$/.test(digits)) {
            errors.pincode = 'Enter a valid 6-digit pincode.';
        } else {
            clean.pincode = digits;
        }
    }

    if (!isPartial || body.addressType !== undefined) {
        const type = trim(body.addressType) || 'Home';
        if (!ALLOWED_TYPES.has(type)) {
            errors.addressType = 'Address type must be Home, Work, or Other.';
        } else {
            clean.addressType = type;
        }
    }

    if (body.deliveryInstructions !== undefined) {
        clean.deliveryInstructions = trim(body.deliveryInstructions).slice(0, 300);
    }

    if (body.lat !== undefined) {
        const num = Number(body.lat);
        clean.lat = body.lat === null || body.lat === '' ? null : (Number.isFinite(num) ? num : null);
    }

    if (body.lng !== undefined) {
        const num = Number(body.lng);
        clean.lng = body.lng === null || body.lng === '' ? null : (Number.isFinite(num) ? num : null);
    }

    if (body.isDefault !== undefined) {
        clean.isDefault = Boolean(body.isDefault);
    }

    return { clean, errors, isValid: Object.keys(errors).length === 0 };
}

async function syncUserDefaultAddress(userId) {
    const defaultAddr = await Address.findOne({ userId }).sort({ isDefault: -1, updatedAt: -1 });
    await User.findByIdAndUpdate(userId, {
        address: defaultAddr ? defaultAddr.formattedAddress : ''
    });
    return defaultAddr;
}

// Auto-migrate legacy User.savedAddresses / User.address into the Address collection once
async function migrateLegacyAddressesIfNeeded(userId) {
    const existingCount = await Address.countDocuments({ userId });
    if (existingCount > 0) return;

    const user = await User.findById(userId).lean();
    if (!user) return;

    const legacyList = Array.isArray(user.savedAddresses) ? user.savedAddresses : [];
    const docsToInsert = [];

    if (legacyList.length > 0) {
        legacyList.forEach((old, idx) => {
            const full = String(old.fullAddress || '').trim();
            if (!full) return;
            const pinMatch = full.match(/\b(\d{6})\b/);
            const parts = full.split(',').map((s) => s.trim()).filter(Boolean);
            const fallbackPhone = String(old.phone || user.phone || '').replace(/\D/g, '').slice(-10);
            docsToInsert.push({
                userId,
                fullName: String(old.receiverName || user.username || 'User').trim(),
                mobileNumber: /^[6-9]\d{9}$/.test(fallbackPhone) ? fallbackPhone : '9999999999',
                houseFlatBuilding: String(old.houseNo || parts[0] || full).trim().slice(0, 200),
                areaStreetLocality: String(old.building || parts[1] || full).trim().slice(0, 250),
                landmark: String(old.landmark || '').trim().slice(0, 150),
                city: parts.length >= 3 ? parts[parts.length - 3].slice(0, 100) : 'City',
                state: parts.length >= 2 ? parts[parts.length - 2].replace(/\d+/g, '').trim().slice(0, 100) || 'State' : 'State',
                pincode: pinMatch ? pinMatch[1] : '000000',
                addressType: ALLOWED_TYPES.has(old.type) ? old.type : 'Home',
                deliveryInstructions: '',
                lat: Number.isFinite(Number(old.lat)) ? Number(old.lat) : null,
                lng: Number.isFinite(Number(old.lng)) ? Number(old.lng) : null,
                isDefault: Boolean(old.isDefault) || idx === 0
            });
        });
    } else if (user.address && String(user.address).trim()) {
        const full = String(user.address).trim();
        const pinMatch = full.match(/\b(\d{6})\b/);
        const parts = full.split(',').map((s) => s.trim()).filter(Boolean);
        const fallbackPhone = String(user.phone || '').replace(/\D/g, '').slice(-10);
        docsToInsert.push({
            userId,
            fullName: String(user.username || 'User').trim(),
            mobileNumber: /^[6-9]\d{9}$/.test(fallbackPhone) ? fallbackPhone : '9999999999',
            houseFlatBuilding: String(parts[0] || full).slice(0, 200),
            areaStreetLocality: String(parts.slice(1, 3).join(', ') || full).slice(0, 250),
            landmark: '',
            city: parts.length >= 3 ? parts[parts.length - 3].slice(0, 100) : 'City',
            state: parts.length >= 2 ? parts[parts.length - 2].replace(/\d+/g, '').trim().slice(0, 100) || 'State' : 'State',
            pincode: pinMatch ? pinMatch[1] : '000000',
            addressType: 'Home',
            deliveryInstructions: '',
            isDefault: true
        });
    }

    if (docsToInsert.length > 0) {
        // Guarantee strictly one default
        const defaultIdx = docsToInsert.findIndex((d) => d.isDefault);
        docsToInsert.forEach((d, i) => { d.isDefault = i === (defaultIdx >= 0 ? defaultIdx : 0); });
        for (const doc of docsToInsert) {
            await new Address(doc).save();
        }
        await syncUserDefaultAddress(userId);
    }
}

// All routes require authenticated user; never cache private address data
router.use(requireAuth);
router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

// GET /api/addresses -> list all addresses belonging to authenticated user
router.get('/', async (req, res) => {
    try {
        await migrateLegacyAddressesIfNeeded(req.authUser.id);
        const addresses = await Address.find({ userId: req.authUser.id })
            .sort({ isDefault: -1, updatedAt: -1 });
        return res.json({ success: true, addresses });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to load saved addresses.', error: err.message });
    }
});

// POST /api/addresses -> create a new address for authenticated user
router.post('/', async (req, res) => {
    try {
        const { clean, errors, isValid } = validateAddressPayload(req.body || {}, false);
        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: Object.values(errors)[0] || 'Invalid address details.',
                errors
            });
        }

        const existingCount = await Address.countDocuments({ userId: req.authUser.id });
        const shouldBeDefault = existingCount === 0 || Boolean(clean.isDefault);

        if (shouldBeDefault) {
            await Address.updateMany({ userId: req.authUser.id }, { $set: { isDefault: false } });
        }

        const created = new Address({
            ...clean,
            userId: req.authUser.id,
            isDefault: shouldBeDefault
        });
        await created.save();
        await syncUserDefaultAddress(req.authUser.id);

        const addresses = await Address.find({ userId: req.authUser.id })
            .sort({ isDefault: -1, updatedAt: -1 });

        return res.status(201).json({
            success: true,
            address: created,
            addresses,
            message: 'Address saved successfully.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to save address.', error: err.message });
    }
});

// PUT /api/addresses/:id -> edit an existing address owned by authenticated user
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid address ID.' });
        }

        const address = await Address.findOne({ _id: id, userId: req.authUser.id });
        if (!address) {
            return res.status(404).json({ success: false, message: 'Address not found.' });
        }

        const { clean, errors, isValid } = validateAddressPayload(req.body || {}, true);
        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: Object.values(errors)[0] || 'Invalid address details.',
                errors
            });
        }

        if (clean.isDefault === true) {
            await Address.updateMany({ userId: req.authUser.id, _id: { $ne: address._id } }, { $set: { isDefault: false } });
        }

        Object.assign(address, clean);
        await address.save();

        // Ensure user always has at least one default if they have any addresses
        const hasDefault = await Address.exists({ userId: req.authUser.id, isDefault: true });
        if (!hasDefault) {
            address.isDefault = true;
            await address.save();
        }

        await syncUserDefaultAddress(req.authUser.id);
        const addresses = await Address.find({ userId: req.authUser.id })
            .sort({ isDefault: -1, updatedAt: -1 });

        return res.json({
            success: true,
            address,
            addresses,
            message: 'Address updated successfully.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to update address.', error: err.message });
    }
});

// PATCH /api/addresses/:id/default -> set address as default (only one per user)
router.patch('/:id/default', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid address ID.' });
        }

        const address = await Address.findOne({ _id: id, userId: req.authUser.id });
        if (!address) {
            return res.status(404).json({ success: false, message: 'Address not found.' });
        }

        await Address.updateMany({ userId: req.authUser.id }, { $set: { isDefault: false } });
        address.isDefault = true;
        await address.save();
        await syncUserDefaultAddress(req.authUser.id);

        const addresses = await Address.find({ userId: req.authUser.id })
            .sort({ isDefault: -1, updatedAt: -1 });

        return res.json({
            success: true,
            address,
            addresses,
            message: 'Default address updated.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to set default address.', error: err.message });
    }
});

// DELETE /api/addresses/:id -> delete address owned by authenticated user; promote another if default
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid address ID.' });
        }

        const deleted = await Address.findOneAndDelete({ _id: id, userId: req.authUser.id });
        if (!deleted) {
            return res.status(404).json({ success: false, message: 'Address not found.' });
        }

        if (deleted.isDefault) {
            const replacement = await Address.findOne({ userId: req.authUser.id })
                .sort({ updatedAt: -1 });
            if (replacement) {
                replacement.isDefault = true;
                await replacement.save();
            }
        }

        await syncUserDefaultAddress(req.authUser.id);
        const addresses = await Address.find({ userId: req.authUser.id })
            .sort({ isDefault: -1, updatedAt: -1 });

        return res.json({
            success: true,
            deletedId: id,
            addresses,
            message: 'Address deleted successfully.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Failed to delete address.', error: err.message });
    }
});

module.exports = router;

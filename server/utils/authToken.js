const crypto = require('crypto');

const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || process.env.JWT_SECRET || 'food-express-secure-address-token-key-v1';
if (process.env.NODE_ENV === 'production' && !process.env.AUTH_TOKEN_SECRET && !process.env.JWT_SECRET) {
    console.warn('[SECURITY] AUTH_TOKEN_SECRET / JWT_SECRET is not set in production. Please configure a strong secret env var.');
}
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function createAuthToken(user) {
    const payload = {
        uid: String(user._id),
        username: String(user.username || ''),
        role: String(user.role || 'user'),
        exp: Date.now() + TOKEN_TTL_MS
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = crypto
        .createHmac('sha256', TOKEN_SECRET)
        .update(encoded)
        .digest('base64url');
    return `${encoded}.${signature}`;
}

function verifyAuthToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [encoded, signature] = parts;
    const expected = crypto
        .createHmac('sha256', TOKEN_SECRET)
        .update(encoded)
        .digest('base64url');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    try {
        const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
        if (!payload?.uid || !payload?.exp || Date.now() > payload.exp) return null;
        return payload;
    } catch {
        return null;
    }
}

function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyAuthToken(bearer);

    if (!payload) {
        return res.status(401).json({
            success: false,
            message: 'Authentication required. Please log in again.'
        });
    }

    req.authUser = {
        id: payload.uid,
        username: payload.username,
        role: payload.role
    };
    return next();
}

const ALLOWED_STAFF_ROLES = new Set(['admin', 'support']);

async function requireAdminOrSupport(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyAuthToken(bearer);

    if (!payload) {
        return res.status(401).json({
            success: false,
            message: 'Authentication required. Please log in as admin or support staff.'
        });
    }

    try {
        const User = require('../models/User');
        const dbUser = await User.findById(payload.uid)
            .select('username role isBlocked')
            .lean();

        if (!dbUser || dbUser.isBlocked) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Account is inactive or unavailable.'
            });
        }

        const role = String(dbUser.role || 'user').toLowerCase();
        if (!ALLOWED_STAFF_ROLES.has(role)) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Admin or Support role required.'
            });
        }

        req.authUser = {
            id: String(dbUser._id),
            username: String(dbUser.username || payload.username || 'Staff'),
            role
        };
        return next();
    } catch (err) {
        return res.status(500).json({
            success: false,
            message: 'Failed to verify staff permissions.'
        });
    }
}

function requireAdmin(req, res, next) {
    if (!req.authUser || req.authUser.role !== 'admin') {
        return res.status(403).json({
            success: false,
            message: 'Admin access required.'
        });
    }
    return next();
}

function isSelfOrAdmin(req, targetUsername) {
    if (!req.authUser) return false;
    if (req.authUser.role === 'admin') return true;
    return String(req.authUser.username || '').toLowerCase() === String(targetUsername || '').toLowerCase();
}

module.exports = {
    createAuthToken,
    verifyAuthToken,
    requireAuth,
    requireAdmin,
    requireAdminOrSupport,
    isSelfOrAdmin
};

const crypto = require('crypto');

const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || process.env.JWT_SECRET || 'food-express-secure-address-token-key-v1';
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

module.exports = {
    createAuthToken,
    verifyAuthToken,
    requireAuth
};
